// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {DeployGuard} from "../src/DeployGuard.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {LaunchToken} from "../src/LaunchToken.sol";
import {PancakeMigrator} from "../src/PancakeMigrator.sol";
import {IDexMigrator} from "../src/interfaces/IDex.sol";
import {MockFactory, MockPair, MockRouter, MockWETH} from "./MockPancake.sol";

interface Vm {
    function deal(address account, uint256 newBalance) external;
    function prank(address msgSender) external;
    function expectRevert(bytes calldata revertData) external;
}

contract ReenterMigrator is IDexMigrator {
    function migrate(address, uint256, uint256) external payable returns (address) {
        Launchpad(payable(msg.sender)).create("Nope", "NOPE");
        return address(0xBEEF);
    }
}

contract LaunchpadTest {
    bool public IS_TEST = true;

    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal creator = address(0xC0FFEE);
    address internal trader = address(0xBEEF);
    address internal fees = address(0xFEE5);

    Launchpad internal pad;
    address internal token;

    function setUp() public {
        pad = _deploy(address(0));
        token = _create(pad);
    }

    function test_buyVectorRaisesPriceAndSplitsFee() public {
        _buy(0.1 ether);
        assertEq(LaunchToken(token).balanceOf(trader), 144131028207462);
        assertEq(pad.creatorFees(creator), 300000000000000);
        assertEq(pad.protocolFees(), 700000000000000);
        uint256 first = LaunchToken(token).balanceOf(trader);
        _buy(0.1 ether);
        uint256 second = LaunchToken(token).balanceOf(trader) - first;
        assertEq(second, 120309706350135);
        assertTrue(second < first);
        assertEq(address(pad).balance, pad.reservedQuote());
    }

    function test_sellHalfReturnsSharedQuote() public {
        _buy(0.1 ether);
        uint256 half = 144131028207462 / 2;
        vm.prank(trader);
        LaunchToken(token).approve(address(pad), half);
        uint256 beforeBalance = trader.balance;
        vm.prank(trader);
        pad.sell(token, half);
        assertEq(trader.balance - beforeBalance, 51316336350643415);
        assertEq(pad.creatorFees(creator), 300000000000000 + 155504049547404);
        assertEq(pad.protocolFees(), 700000000000000 + 362842782277276);
        assertEq(address(pad).balance, pad.reservedQuote());
    }

    function test_capBuyLocksAndGraduationBurnsLp() public {
        vm.deal(trader, 2 ether);
        vm.prank(trader);
        pad.buy{value: 2 ether}(token);
        assertEq(LaunchToken(token).balanceOf(trader), Launchpad(pad).CURVE_SUPPLY());
        assertEq(trader.balance, 2 ether - 1010101010101010101);
        (, , , , uint256 realToken, Launchpad.Phase phase,) = pad.curves(token);
        assertEq(realToken, 0);
        assertEq(uint256(phase), uint256(Launchpad.Phase.Locked));

        vm.expectRevert(abi.encodeWithSelector(Launchpad.NotTrading.selector));
        vm.prank(trader);
        pad.buy{value: 0.1 ether}(token);

        pad.graduate(token);
        (, , , , , Launchpad.Phase done, address pair) = pad.curves(token);
        assertEq(uint256(done), uint256(Launchpad.Phase.Graduated));
        assertEq(MockPair(pair).reserveQuote(), 1 ether);
        assertEq(MockPair(pair).reserveToken(), Launchpad(pad).LP_SUPPLY());
        assertTrue(MockPair(pair).lpOf(PancakeMigrator(address(pad.migrator())).DEAD()) > 0);
        assertEq(MockPair(pair).lpOf(creator), 0);
        assertEq(MockPair(pair).lpOf(address(pad)), 0);
        assertEq(address(pad).balance, pad.reservedQuote());

        vm.expectRevert(abi.encodeWithSelector(Launchpad.BadPhase.selector));
        pad.graduate(token);
    }

    function test_graduateBeforeThresholdReverts() public {
        _buy(0.1 ether);
        vm.expectRevert(abi.encodeWithSelector(Launchpad.BadPhase.selector));
        pad.graduate(token);
    }

    function test_reentrancyOnGraduateRevertsAndStaysLocked() public {
        Launchpad unsafePad = _deployReentering();
        address unsafeToken = _create(unsafePad);
        vm.deal(trader, 2 ether);
        vm.prank(trader);
        unsafePad.buy{value: 2 ether}(unsafeToken);
        vm.expectRevert(abi.encodeWithSelector(Launchpad.Reentrancy.selector));
        unsafePad.graduate(unsafeToken);
        (, , , , , Launchpad.Phase phase,) = unsafePad.curves(unsafeToken);
        assertEq(uint256(phase), uint256(Launchpad.Phase.Locked));
    }

    function test_claims() public {
        _buy(0.1 ether);
        uint256 owed = pad.creatorFees(creator);
        vm.prank(creator);
        pad.claimCreatorFees();
        assertEq(creator.balance, owed);
        assertEq(pad.creatorFees(creator), 0);
        vm.prank(fees);
        pad.claimProtocolFees(fees);
        assertEq(fees.balance, 700000000000000);
        vm.expectRevert(abi.encodeWithSelector(Launchpad.NotFeeRecipient.selector));
        vm.prank(trader);
        pad.claimProtocolFees(trader);
        assertEq(address(pad).balance, pad.reservedQuote());
    }

    function test_rejectsBlankNameAndMainnet() public {
        vm.expectRevert(abi.encodeWithSelector(Launchpad.BadName.selector));
        vm.prank(creator);
        pad.create("", "LILY");
        vm.expectRevert(abi.encodeWithSelector(DeployGuard.MainnetRefused.selector, uint256(56)));
        DeployGuard.assertTestnet(56);
        vm.expectRevert(abi.encodeWithSelector(DeployGuard.MainnetRefused.selector, uint256(1)));
        DeployGuard.assertTestnet(1);
        DeployGuard.assertTestnet(97);
    }

    function _deploy(address) internal returns (Launchpad) {
        MockFactory factory = new MockFactory();
        MockRouter router = new MockRouter(address(factory), address(new MockWETH()));
        return new Launchpad(IDexMigrator(address(new PancakeMigrator(address(router)))), fees);
    }

    function _deployReentering() internal returns (Launchpad) {
        return new Launchpad(IDexMigrator(address(new ReenterMigrator())), fees);
    }

    function _create(Launchpad target) internal returns (address created) {
        vm.prank(creator);
        created = target.create("Lily", "LILY");
    }

    function _buy(uint256 value) internal {
        vm.deal(trader, trader.balance + value);
        vm.prank(trader);
        pad.buy{value: value}(token);
    }

    function assertEq(uint256 a, uint256 b) internal pure {
        require(a == b, "eq");
    }

    function assertEq(address a, address b) internal pure {
        require(a == b, "eq-addr");
    }

    function assertTrue(bool value) internal pure {
        require(value, "true");
    }
}
