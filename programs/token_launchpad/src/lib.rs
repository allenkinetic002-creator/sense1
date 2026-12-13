use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("TVLau11111111111111111111111111111111111111");

#[program]
pub mod token_launchpad {
    use super::*;

    pub fn initialize_curve(
        ctx: Context<InitializeCurve>,
        virtual_sol_reserves: u64,
        initial_token_reserves: u64,
        graduation_lamports: u64,
    ) -> Result<()> {
        let curve = &mut ctx.accounts.curve;
        curve.creator = ctx.accounts.creator.key();
        curve.mint = ctx.accounts.mint.key();
        curve.virtual_sol_reserves = virtual_sol_reserves;
        curve.virtual_token_reserves = initial_token_reserves;
        curve.real_sol_reserves = 0;
        curve.real_token_reserves = initial_token_reserves;
        curve.graduation_lamports = graduation_lamports;
        curve.graduated = false;
        curve.bump = ctx.bumps.curve;
        Ok(())
    }

    pub fn buy(ctx: Context<TradeCurve>, sol_amount: u64, min_tokens_out: u64) -> Result<()> {
        let curve = &mut ctx.accounts.curve;
        require!(!curve.graduated, LaunchpadError::AlreadyGraduated);
        require!(sol_amount > 0, LaunchpadError::ZeroAmount);

        let fee = sol_amount / 100; // 1%
        let net_sol = sol_amount.saturating_sub(fee);
        let tokens_out = ((curve.virtual_token_reserves as u128)
            .checked_mul(net_sol as u128)
            .unwrap()
            / ((curve.virtual_sol_reserves as u128) + (net_sol as u128))) as u64;

        require!(tokens_out >= min_tokens_out, LaunchpadError::SlippageExceeded);

        curve.virtual_sol_reserves = curve.virtual_sol_reserves.checked_add(net_sol).unwrap();
        curve.real_sol_reserves = curve.real_sol_reserves.checked_add(net_sol).unwrap();
        curve.virtual_token_reserves = curve.virtual_token_reserves.checked_sub(tokens_out).unwrap();
        curve.real_token_reserves = curve.real_token_reserves.checked_sub(tokens_out).unwrap();

        if curve.graduation_lamports > 0 && curve.real_sol_reserves >= curve.graduation_lamports {
            curve.graduated = true;
        }

        let mint_key = curve.mint;
        let seeds = &[b"curve", mint_key.as_ref(), &[curve.bump]];
        let signer = &[&seeds[..]];
        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.curve_vault.to_account_info(),
                to: ctx.accounts.user_token_account.to_account_info(),
                authority: ctx.accounts.curve.to_account_info(),
            },
            signer,
        );
        token::transfer(cpi_ctx, tokens_out)?;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeCurve<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = creator,
        space = 8 + 32 + 32 + 8 * 5 + 1 + 1,
        seeds = [b"curve", mint.key().as_ref()],
        bump
    )]
    pub curve: Account<'info, BondingCurveState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct TradeCurve<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(mut, seeds = [b"curve", curve.mint.as_ref()], bump = curve.bump)]
    pub curve: Account<'info, BondingCurveState>,
    #[account(mut)]
    pub curve_vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[account]
pub struct BondingCurveState {
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub virtual_sol_reserves: u64,
    pub virtual_token_reserves: u64,
    pub real_sol_reserves: u64,
    pub real_token_reserves: u64,
    pub graduation_lamports: u64,
    pub graduated: bool,
    pub bump: u8,
}

#[error_code]
pub enum LaunchpadError {
    #[msg("Bonding curve has already graduated to DEX.")]
    AlreadyGraduated,
    #[msg("Amount must be greater than zero.")]
    ZeroAmount,
    #[msg("Slippage tolerance exceeded.")]
    SlippageExceeded,
}
