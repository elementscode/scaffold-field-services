-- The rows the books start with in every environment: the chart of accounts.
--
-- The hooks of setup/packages.ts post to three of these accounts with the
-- ledger's own posting functions, which find each account by its code: an
-- invoice that is sent debits 1100 Accounts Receivable and credits 4000
-- Service Income, and a payment debits 1010 Checking and credits 1100. The
-- other accounts are for entries a person posts by hand. Accounts are
-- renamed and added on the Accounts page.
--
-- app/shared/books/chart.ts lists the same accounts for the tests. Change
-- both together.

insert into accountingLedger.accounts (
  code,
  name,
  kind
)
select
  first.code,
  first.name,
  first.kind
from (
  values
    ('1010', 'Checking', 'asset'),
    ('1100', 'Accounts Receivable', 'asset'),
    ('1500', 'Vehicles and Equipment', 'asset'),
    ('2000', 'Accounts Payable', 'liability'),
    ('3000', 'Owner''s Capital', 'equity'),
    ('3900', 'Retained Earnings', 'equity'),
    ('4000', 'Service Income', 'income'),
    ('5000', 'Materials and Supplies', 'cogs'),
    ('6000', 'Wages', 'expense'),
    ('6100', 'Fuel', 'expense'),
    ('6200', 'Equipment Repairs', 'expense'),
    ('6300', 'Insurance', 'expense'),
    ('6510', 'Rent', 'expense')
) as first (code, name, kind)
on conflict (code) do nothing;
