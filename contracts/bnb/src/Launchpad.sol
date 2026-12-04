// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {CurveMath} from "./CurveMath.sol";
import {IDexMigrator} from "./interfaces/IDex.sol";
import {LaunchToken} from "./LaunchToken.sol";

/// @notice BNB-chain launchpad. Quote is native tBNB. Graduation calls a PancakeSwap V2 migrator.
///         Defaults are testnet-sized: 1 tBNB completes the curve. This contract does not deploy itself.
contract Launchpad {
    uint256 public constant CURVE_SUPPLY = 800_000_000 * 10 ** 6;
    uint256 public constant LP_SUPPLY = CURVE_SUPPLY / 2;
    uint256 public constant GRADUATION_QUOTE = 1 ether;

    enum Phase { Trading, Locked, Graduated }

    struct Curve {
        address creator;
        uint256 virtualQuote;
        uint256 virtualToken;
        uint256 realQuote;
        uint256 realToken;
        Phase phase;
        address pair;
    }

    error BadName();
    error BadSymbol();
    error Missing();
    error NotTrading();
    error BadPhase();
    error BadAmount();
    error NothingToClaim();
    error NotFeeRecipient();
    error TransferFailed();
    error Reentrancy();

    IDexMigrator public immutable migrator;
    address public immutable feeRecipient;

    mapping(address token => Curve curve) public curves;
    mapping(address creator => uint256 amount) public creatorFees;
    uint256 public protocolFees;
    uint256 public outstandingCreatorFees;
    uint256 public activeQuote;
    uint256 private _lock;

    event Created(address indexed token, address indexed creator, string name, string symbol);
    event Trade(address indexed token, address indexed trader, bool buy, uint256 quote, uint256 tokens);
    event Graduated(address indexed token, address indexed pair, uint256 tokens, uint256 quote);
    event FeesClaimed(address indexed to, uint256 amount);

    modifier nonReentrant() {
        if (_lock == 1) revert Reentrancy();
        _lock = 1;
        _;
        _lock = 0;
    }

    constructor(IDexMigrator migrator_, address feeRecipient_) {
        if (address(migrator_) == address(0) || feeRecipient_ == address(0)) revert BadAmount();
        migrator = migrator_;
        feeRecipient = feeRecipient_;
    }

    function reservedQuote() external view returns (uint256) {
        return activeQuote + protocolFees + outstandingCreatorFees;
    }

    function create(string calldata name, string calldata symbol) external nonReentrant returns (address token) {
        if (bytes(name).length < 1 || bytes(name).length > 32) revert BadName();
        if (bytes(symbol).length < 1 || bytes(symbol).length > 8) revert BadSymbol();
        token = address(new LaunchToken(name, symbol, CURVE_SUPPLY + LP_SUPPLY, address(this)));
        curves[token] = Curve({
            creator: msg.sender,
            virtualQuote: GRADUATION_QUOTE,
            virtualToken: CURVE_SUPPLY * 2,
            realQuote: 0,
            realToken: CURVE_SUPPLY,
            phase: Phase.Trading,
            pair: address(0)
        });
        emit Created(token, msg.sender, name, symbol);
    }

    function buy(address token) external payable nonReentrant {
        Curve storage curve = _trading(token);
        if (msg.value == 0) revert BadAmount();
        uint256 maxNet = CurveMath.maxQuoteIn(curve.virtualQuote, curve.virtualToken, curve.realToken);
        (uint256 grossUsed, uint256 refund, uint256 net, uint256 protocolFee, uint256 creatorFee) =
            CurveMath.capGross(msg.value, maxNet);
        if (net == 0 || grossUsed != net + protocolFee + creatorFee) revert BadAmount();
        uint256 bought = CurveMath.tokensOut(curve.virtualQuote, curve.virtualToken, net);
        if (bought == 0 || bought > curve.realToken) revert BadAmount();

        curve.virtualQuote += net;
        curve.virtualToken -= bought;
        curve.realQuote += net;
        curve.realToken -= bought;
        protocolFees += protocolFee;
        creatorFees[curve.creator] += creatorFee;
        outstandingCreatorFees += creatorFee;
        activeQuote += net;
        if (curve.realQuote >= GRADUATION_QUOTE || curve.realToken == 0) curve.phase = Phase.Locked;

        LaunchToken(token).transfer(msg.sender, bought);
        emit Trade(token, msg.sender, true, net, bought);
        if (refund > 0) _send(msg.sender, refund);
    }

    function sell(address token, uint256 tokensIn) external nonReentrant {
        Curve storage curve = _trading(token);
        if (tokensIn == 0 || tokensIn > CURVE_SUPPLY - curve.realToken) revert BadAmount();
        uint256 gross = CurveMath.quoteOut(curve.virtualQuote, curve.virtualToken, tokensIn);
        if (gross == 0 || gross > curve.realQuote) revert BadAmount();
        (uint256 net,, uint256 protocolFee, uint256 creatorFee) = CurveMath.splitFee(gross);

        curve.virtualQuote -= gross;
        curve.virtualToken += tokensIn;
        curve.realQuote -= gross;
        curve.realToken += tokensIn;
        protocolFees += protocolFee;
        creatorFees[curve.creator] += creatorFee;
        outstandingCreatorFees += creatorFee;
        activeQuote -= gross;
        LaunchToken(token).transferFrom(msg.sender, address(this), tokensIn);
        emit Trade(token, msg.sender, false, net, tokensIn);
        _send(msg.sender, net);
    }

    function graduate(address token) external nonReentrant {
        Curve storage curve = curves[token];
        if (curve.creator == address(0)) revert Missing();
        if (curve.phase != Phase.Locked) revert BadPhase();
        uint256 quote = curve.realQuote;
        uint256 tokens = curve.realToken + LP_SUPPLY;
        curve.phase = Phase.Graduated;
        curve.realQuote = 0;
        curve.realToken = 0;
        activeQuote -= quote;
        LaunchToken(token).approve(address(migrator), tokens);
        address pair = migrator.migrate{value: quote}(token, tokens, quote);
        curve.pair = pair;
        emit Graduated(token, pair, tokens, quote);
    }

    function claimCreatorFees() external nonReentrant {
        uint256 amount = creatorFees[msg.sender];
        if (amount == 0) revert NothingToClaim();
        creatorFees[msg.sender] = 0;
        outstandingCreatorFees -= amount;
        emit FeesClaimed(msg.sender, amount);
        _send(msg.sender, amount);
    }

    function claimProtocolFees(address to) external nonReentrant {
        if (msg.sender != feeRecipient) revert NotFeeRecipient();
        if (to == address(0)) revert BadAmount();
        uint256 amount = protocolFees;
        if (amount == 0) revert NothingToClaim();
        protocolFees = 0;
        emit FeesClaimed(to, amount);
        _send(to, amount);
    }

    function _trading(address token) internal view returns (Curve storage curve) {
        curve = curves[token];
        if (curve.creator == address(0)) revert Missing();
        if (curve.phase != Phase.Trading) revert NotTrading();
    }

    function _send(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
