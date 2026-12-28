// SPDX-License-Identifier: MIT
// Prototype. Not audited.
pragma solidity 0.8.26;

import {PQRegistry, Sigs} from "./PQRegistry.sol";

interface ICas20Portal {
    struct Cas20Params {
        string name; string symbol; string meta; uint8 dexThresh; bytes32 salt; uint8 migratorType; address quoteToken; uint256 quoteAmt;
        bytes permitData; bytes32 extensionID; bytes extensionData; uint8 dexId; uint64 antiFarmerDuration; uint256 totalSupply;
    }
    struct Swap { address inputToken; address outputToken; uint256 inputAmount; uint256 minOutputAmount; bytes permitData; }
    struct Quote { uint8 enabled; uint8 defaultCurve; uint8 alternativeCurve; uint8 nativeToQuoteSwapType; uint8 dexId; }
    function newCas20HookToken(Cas20Params calldata params) external payable returns (address);
    function swapExactInput(Swap calldata params) external payable returns (uint256);
    function getQuoteTokenConfiguration(address quoteToken) external view returns (Quote memory);
}

/**
 * Verifies two post-quantum signatures, then creates a Flap CAS20 token (no buy or sell tax) in the same
 * transaction. The optional first buy is always paid in BNB; for non-BNB quotes it is a Portal swap right
 * after creation, so it cannot be front-run. Tokens and any change go back to the caller.
 *
 * One exception is the platform quote token: Flap only accepts it with a signed curve extension, there is no
 * BNB route, and the first buy is paid in that token straight from the caller's balance.
 *
 * The signing domain differs from the tax launcher, so a signature can never be replayed across modes.
 * Only plain wallets may call, which keeps the signatures in the top-level transaction input.
 */
contract PQCas20Launcher {
    struct Request {
        address token;           // predicted from the salt
        string name;
        string symbol;
        string meta;
        bytes32 salt;
        address quoteToken;
        uint96 firstBuy;         // BNB, or the platform quote token when that is the quote
        uint128 minOut;          // least tokens the creator must receive for firstBuy
        uint16 antiFarmerDays;
        uint64 deadline;
        uint32 keyVersion;
        bytes32 extensionID;     // both empty except for the platform quote
        bytes extensionData;
    }
    struct Record { bytes32 digest; uint64 deadline; uint32 keyVersion; address quote; uint64 blockNumber; PQRegistry.Mode mode; uint16 antiFarmerDays; address creator; uint96 firstBuy; uint128 minOut; }

    address public constant PORTAL = 0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0;
    uint256 public constant SUPPLY = 1_000_000_000e18;
    uint8 private constant LAUNCH_ROLE = 0;

    PQRegistry public immutable registry;
    address public immutable quoteAdmin;
    address public immutable platformQuote;
    mapping(address => bool) public quoteAllowed;
    address[] public tokens;
    mapping(address => Record) private records;
    uint256 private lock;

    event Launched(address indexed token, address indexed creator, bytes32 digest, uint32 keyVersion, PQRegistry.Mode mode);
    event QuoteSet(address indexed quote, bool allowed);

    constructor(PQRegistry registry_, address quoteAdmin_, address platformQuote_, address[] memory quotes) {
        registry = registry_; quoteAdmin = quoteAdmin_; platformQuote = platformQuote_;
        for (uint256 i; i < quotes.length; ++i) { quoteAllowed[quotes[i]] = true; emit QuoteSet(quotes[i], true); }
        quoteAllowed[platformQuote_] = true; emit QuoteSet(platformQuote_, true);
    }

    /// Opens or closes a quote token. Has no power over existing tokens or funds.
    function setQuote(address quote, bool allowed) external {
        require(msg.sender == quoteAdmin, "admin");
        quoteAllowed[quote] = allowed;
        emit QuoteSet(quote, allowed);
    }

    /// BNB, plus screened quotes that Flap has enabled with a native BNB conversion
    function isQuoteTokenSupported(address q) public view returns (bool) {
        if (q != address(0) && q == platformQuote) return quoteAllowed[q]; // Flap itself checks the curve signature
        ICas20Portal.Quote memory c = ICas20Portal(PORTAL).getQuoteTokenConfiguration(q);
        if (c.enabled != 1 || c.dexId != 0) return false;
        return q == address(0) || (quoteAllowed[q] && (c.nativeToQuoteSwapType == 3 || c.nativeToQuoteSwapType == 7));
    }

    /// The 32 bytes both algorithms sign
    function digestOf(Request calldata r, address creator) public view returns (bytes32) {
        PQRegistry.KeySet memory k = registry.keySet(LAUNCH_ROLE, r.keyVersion);
        bytes32 text = keccak256(abi.encode(keccak256(bytes(r.name)), keccak256(bytes(r.symbol)), keccak256(bytes(r.meta))));
        bytes32 terms = keccak256(abi.encode(r.quoteToken, r.firstBuy, r.minOut, r.antiFarmerDays, r.deadline, r.keyVersion, r.extensionID, keccak256(r.extensionData)));
        return keccak256(abi.encode(keccak256("PQFlap.Cas20.v1"), block.chainid, address(this), k.slh, k.ml, creator, r.token, r.salt, text, terms));
    }

    function launch(Request calldata r, Sigs calldata g) external payable returns (address token) {
        require(lock == 0, "reentry"); lock = 1;
        require(msg.sender == tx.origin && msg.sender.code.length == 0, "wallet only");
        require(block.timestamp <= r.deadline, "expired");
        require(r.antiFarmerDays <= 365, "anti farmer");
        bool direct = r.quoteToken != address(0) && r.quoteToken == platformQuote;
        require(msg.value == (direct ? 0 : uint256(r.firstBuy)), "value");
        require(direct == (r.extensionID != bytes32(0)) && direct == (r.extensionData.length > 0), "extension");
        require((r.firstBuy == 0) == (r.minOut == 0), "min out");
        require(isQuoteTokenSupported(r.quoteToken), "quote");
        bytes32 digest = digestOf(r, msg.sender);
        require(registry.check(LAUNCH_ROLE, r.keyVersion, digest, g), "pq");

        uint256 nativeBefore = address(this).balance - msg.value;
        bool native = r.quoteToken == address(0);
        uint256 quoteBefore = native ? 0 : _balance(r.quoteToken);
        if (direct && r.firstBuy > 0) {
            // take exactly what arrives, so a transfer fee on the quote token cannot draw on anything else
            _transferFrom(r.quoteToken, msg.sender, r.firstBuy);
            require(_balance(r.quoteToken) - quoteBefore == r.firstBuy, "quote fee");
            _approve(r.quoteToken, r.firstBuy);
        }

        uint256 value = native ? r.firstBuy : 0;
        uint256 quoteAmount = native || direct ? r.firstBuy : 0;
        token = ICas20Portal(PORTAL).newCas20HookToken{value: value}(_params(r, quoteAmount));
        require(token == r.token, "token");
        records[token] = Record(digest, r.deadline, r.keyVersion, r.quoteToken, uint64(block.number), registry.mode(), r.antiFarmerDays, msg.sender, r.firstBuy, r.minOut);
        tokens.push(token);
        emit Launched(token, msg.sender, digest, r.keyVersion, registry.mode());

        if (!native && !direct && r.firstBuy > 0) {
            ICas20Portal(PORTAL).swapExactInput{value: r.firstBuy}(ICas20Portal.Swap(address(0), token, r.firstBuy, r.minOut, ""));
        }

        // hand over everything that arrived here, then check the creator really received it
        uint256 bought = _balance(token);
        require(bought >= r.minOut, "slippage");
        if (bought > 0) {
            uint256 before = _balanceOf(token, msg.sender);
            _transfer(token, msg.sender, bought);
            require(_balanceOf(token, msg.sender) - before >= r.minOut, "received");
        }
        if (direct && r.firstBuy > 0) _approve(r.quoteToken, 0);
        if (!native) {
            uint256 left = _balance(r.quoteToken) - quoteBefore;
            if (left > 0) _transfer(r.quoteToken, msg.sender, left);
        }
        uint256 refund = address(this).balance - nativeBefore;
        if (refund > 0) { (bool ok,) = msg.sender.call{value: refund}(""); require(ok, "refund"); }
        lock = 0;
    }

    function _params(Request calldata r, uint256 quoteAmount) private pure returns (ICas20Portal.Cas20Params memory p) {
        p.name = r.name; p.symbol = r.symbol; p.meta = r.meta; p.salt = r.salt;
        p.dexThresh = 1;
        p.migratorType = 3; // PancakeSwap Infinity CL
        p.quoteToken = r.quoteToken;
        p.quoteAmt = quoteAmount;
        p.extensionID = r.extensionID;
        p.extensionData = r.extensionData;
        p.antiFarmerDuration = uint64(r.antiFarmerDays) * 1 days;
        p.totalSupply = SUPPLY;
    }

    function tokenCount() external view returns (uint256) { return tokens.length; }

    function record(address token) external view returns (Record memory) { return records[token]; }

    function _balance(address token) private view returns (uint256) { return _balanceOf(token, address(this)); }

    // CAS20 tokens are native and may report no code, so only the return data is checked
    function _balanceOf(address token, address owner) private view returns (uint256 v) {
        (bool ok, bytes memory d) = token.staticcall(abi.encodeWithSelector(0x70a08231, owner));
        require(ok && d.length >= 32, "balance");
        v = abi.decode(d, (uint256));
    }

    function _transfer(address token, address to, uint256 amount) private {
        (bool ok, bytes memory d) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(ok && (d.length == 0 || abi.decode(d, (bool))), "transfer");
    }

    function _transferFrom(address token, address from, uint256 amount) private {
        (bool ok, bytes memory d) = token.call(abi.encodeWithSelector(0x23b872dd, from, address(this), amount));
        require(ok && (d.length == 0 || abi.decode(d, (bool))), "transfer from");
    }

    function _approve(address token, uint256 amount) private {
        (bool ok, bytes memory d) = token.call(abi.encodeWithSelector(0x095ea7b3, PORTAL, amount));
        require(ok && (d.length == 0 || abi.decode(d, (bool))), "approve");
    }

    receive() external payable {}
}
