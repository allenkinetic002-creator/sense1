use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("Lock111111111111111111111111111111111111111");

#[program]
pub mod token_vault_locker {
    use super::*;

    /// Creates a time-locked or permanently-locked SPL token vault owned by a PDA.
    /// Permanent locks set `is_permanently_locked = true` at creation with NO reset path.
    pub fn create_lock(
        ctx: Context<CreateLock>,
        lock_seed: u64,
        amount: u64,
        unlock_timestamp: i64,
        is_permanent: bool,
    ) -> Result<()> {
        require!(amount > 0, LockerError::InvalidAmount);
        let clock = Clock::get()?;
        if !is_permanent {
            require!(unlock_timestamp > clock.unix_timestamp, LockerError::UnlockTimeInPast);
        }

        let locker = &mut ctx.accounts.locker;
        locker.owner = ctx.accounts.owner.key();
        locker.mint = ctx.accounts.mint.key();
        locker.vault = ctx.accounts.vault.key();
        locker.lock_seed = lock_seed;
        locker.amount = amount;
        locker.created_at = clock.unix_timestamp;
        locker.unlock_timestamp = if is_permanent { 0 } else { unlock_timestamp };
        locker.is_permanently_locked = is_permanent;
        locker.withdrawn = false;
        locker.bump = ctx.bumps.locker;

        let cpi_accounts = Transfer {
            from: ctx.accounts.owner_token_account.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.owner.to_account_info(),
        };
        token::transfer(
            CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts),
            amount,
        )?;

        emit!(TokensLockedEvent {
            locker: locker.key(),
            owner: locker.owner,
            mint: locker.mint,
            amount,
            unlock_timestamp: locker.unlock_timestamp,
            is_permanent,
        });

        Ok(())
    }

    /// Withdraws SPL tokens after unlock_timestamp. Permanently locked vaults always revert.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        let locker = &mut ctx.accounts.locker;
        require!(!locker.is_permanently_locked, LockerError::PermanentlyLocked);
        require!(!locker.withdrawn, LockerError::AlreadyWithdrawn);
        require!(ctx.accounts.owner.key() == locker.owner, LockerError::Unauthorized);

        let clock = Clock::get()?;
        require!(clock.unix_timestamp >= locker.unlock_timestamp, LockerError::LockedYet);

        let amount = locker.amount;
        locker.withdrawn = true;

        let seed_bytes = locker.lock_seed.to_le_bytes();
        let seeds = &[
            b"locker",
            locker.owner.as_ref(),
            locker.mint.as_ref(),
            seed_bytes.as_ref(),
            &[locker.bump],
        ];
        let signer_seeds = &[&seeds[..]];

        let cpi_accounts = Transfer {
            from: ctx.accounts.vault.to_account_info(),
            to: ctx.accounts.recipient_token_account.to_account_info(),
            authority: locker.to_account_info(),
        };
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                cpi_accounts,
                signer_seeds,
            ),
            amount,
        )?;

        emit!(TokensUnlockedEvent {
            locker: locker.key(),
            owner: locker.owner,
            mint: locker.mint,
            amount,
        });

        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(lock_seed: u64)]
pub struct CreateLock<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        constraint = owner_token_account.mint == mint.key(),
        constraint = owner_token_account.owner == owner.key()
    )]
    pub owner_token_account: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = owner,
        space = 8 + LockerState::INIT_SPACE,
        seeds = [b"locker", owner.key().as_ref(), mint.key().as_ref(), &lock_seed.to_le_bytes()],
        bump
    )]
    pub locker: Account<'info, LockerState>,
    #[account(
        init,
        payer = owner,
        token::mint = mint,
        token::authority = locker,
        seeds = [b"vault", locker.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, has_one = vault)]
    pub locker: Account<'info, LockerState>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, constraint = recipient_token_account.mint == locker.mint)]
    pub recipient_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[account]
#[derive(InitSpace)]
pub struct LockerState {
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub lock_seed: u64,
    pub amount: u64,
    pub created_at: i64,
    pub unlock_timestamp: i64,
    pub is_permanently_locked: bool,
    pub withdrawn: bool,
    pub bump: u8,
}

#[event]
pub struct TokensLockedEvent {
    pub locker: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub unlock_timestamp: i64,
    pub is_permanent: bool,
}

#[event]
pub struct TokensUnlockedEvent {
    pub locker: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
}

#[error_code]
pub enum LockerError {
    #[msg("Vault is permanently locked and cannot be withdrawn.")]
    PermanentlyLocked,
    #[msg("Lock has already been withdrawn.")]
    AlreadyWithdrawn,
    #[msg("Unlock timestamp has not been reached.")]
    LockedYet,
    #[msg("Unauthorized.")]
    Unauthorized,
    #[msg("Amount must be greater than zero.")]
    InvalidAmount,
    #[msg("Unlock timestamp must be in the future.")]
    UnlockTimeInPast,
}
