// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

/// @notice Integer virtual-reserve curve shared with the TypeScript and Rust packages.
library CurveMath {
    uint256 internal constant FEE_BPS = 100;
    uint256 internal constant BPS = 10_000;
    uint256 internal constant PROTOCOL_FEE_SHARE_BPS = 7_000;

    error BadAmount();
    error CapFailed();

    function splitFee(uint256 gross)
        public
        pure
        returns (uint256 net, uint256 fee, uint256 protocolFee, uint256 creatorFee)
    {
        fee = gross * FEE_BPS / BPS;
        protocolFee = fee * PROTOCOL_FEE_SHARE_BPS / BPS;
        creatorFee = fee - protocolFee;
        net = gross - fee;
    }

    function tokensOut(uint256 virtualQuote, uint256 virtualToken, uint256 quoteIn) public pure returns (uint256) {
        if (quoteIn == 0) revert BadAmount();
        uint256 newVirtualToken = (virtualQuote * virtualToken) / (virtualQuote + quoteIn);
        if (newVirtualToken >= virtualToken) revert BadAmount();
        return virtualToken - newVirtualToken;
    }

    function quoteOut(uint256 virtualQuote, uint256 virtualToken, uint256 tokensIn) public pure returns (uint256) {
        if (tokensIn == 0) revert BadAmount();
        uint256 newVirtualQuote = (virtualQuote * virtualToken) / (virtualToken + tokensIn);
        if (newVirtualQuote >= virtualQuote) revert BadAmount();
        return virtualQuote - newVirtualQuote;
    }

    function maxQuoteIn(uint256 virtualQuote, uint256 virtualToken, uint256 realToken) public pure returns (uint256) {
        if (virtualToken <= realToken) revert BadAmount();
        return realToken * virtualQuote / (virtualToken - realToken);
    }

    function capGross(uint256 gross, uint256 maxNet)
        public
        pure
        returns (uint256 grossUsed, uint256 refund, uint256 net, uint256 protocolFee, uint256 creatorFee)
    {
        grossUsed = gross;
        (net,, protocolFee, creatorFee) = splitFee(gross);
        if (net > maxNet) {
            grossUsed = maxNet * BPS / (BPS - FEE_BPS);
            (net,, protocolFee, creatorFee) = splitFee(grossUsed);
            if (net > maxNet) {
                grossUsed -= 1;
                (net,, protocolFee, creatorFee) = splitFee(grossUsed);
            }
            if (net > maxNet) revert CapFailed();
        }
        if (grossUsed > gross) revert CapFailed();
        refund = gross - grossUsed;
    }
}
