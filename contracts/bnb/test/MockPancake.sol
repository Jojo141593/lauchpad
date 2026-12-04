// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IPancakeFactory, IPancakeRouter02} from "../src/interfaces/IDex.sol";
import {LaunchToken} from "../src/LaunchToken.sol";

contract MockPair {
    address public token0;
    address public token1;
    uint256 public reserveToken;
    uint256 public reserveQuote;
    mapping(address => uint256) public lpOf;
    uint256 public totalLp;

    constructor(address tokenA, address tokenB) {
        token0 = tokenA;
        token1 = tokenB;
    }

    function seed(address to, uint256 tokenAmount) external payable {
        reserveToken = tokenAmount;
        reserveQuote = msg.value;
        uint256 liquidity = tokenAmount + msg.value;
        lpOf[to] = liquidity;
        totalLp = liquidity;
    }
}

contract MockFactory is IPancakeFactory {
    mapping(address => mapping(address => address)) public override getPair;

    function createPair(address tokenA, address tokenB) external override returns (address pair) {
        require(getPair[tokenA][tokenB] == address(0), "exists");
        pair = address(new MockPair(tokenA, tokenB));
        getPair[tokenA][tokenB] = pair;
        getPair[tokenB][tokenA] = pair;
    }
}

contract MockWETH {}

contract MockRouter is IPancakeRouter02 {
    address public immutable override factory;
    address public immutable override WETH;

    constructor(address factory_, address weth_) {
        factory = factory_;
        WETH = weth_;
    }

    function addLiquidityETH(
        address token,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        address to,
        uint256
    ) external payable override returns (uint256, uint256, uint256) {
        require(msg.value >= amountETHMin, "eth");
        require(amountTokenDesired >= amountTokenMin, "token");
        address pair = IPancakeFactory(factory).getPair(token, WETH);
        if (pair == address(0)) pair = IPancakeFactory(factory).createPair(token, WETH);
        LaunchToken(token).transferFrom(msg.sender, pair, amountTokenDesired);
        MockPair(pair).seed{value: msg.value}(to, amountTokenDesired);
        return (amountTokenDesired, msg.value, amountTokenDesired + msg.value);
    }
}
