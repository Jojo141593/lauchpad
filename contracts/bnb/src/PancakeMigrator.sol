// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IDexMigrator, IERC20, IPancakeFactory, IPancakeRouter02} from "./interfaces/IDex.sol";

/// @notice Moves graduated reserves into a PancakeSwap V2 pair and sends LP to the dead address.
contract PancakeMigrator is IDexMigrator {
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    address public immutable router;

    error QuoteMismatch();
    error PairMissing();

    constructor(address router_) {
        router = router_;
    }

    function migrate(address token, uint256 tokenAmount, uint256 quoteAmount) external payable returns (address pair) {
        if (msg.value != quoteAmount || quoteAmount == 0 || tokenAmount == 0) revert QuoteMismatch();
        IERC20(token).transferFrom(msg.sender, address(this), tokenAmount);
        IERC20(token).approve(router, tokenAmount);
        IPancakeRouter02(router).addLiquidityETH{value: msg.value}(
            token, tokenAmount, tokenAmount, quoteAmount, DEAD, block.timestamp
        );
        address factory = IPancakeRouter02(router).factory();
        address weth = IPancakeRouter02(router).WETH();
        pair = IPancakeFactory(factory).getPair(token, weth);
        if (pair == address(0)) revert PairMissing();
    }
}
