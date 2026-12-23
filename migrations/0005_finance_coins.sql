-- Valor total em moedas por fundo (as moedas são somadas, não contadas uma a uma)
CREATE TABLE fin_count_coins (
  count_id     INTEGER NOT NULL REFERENCES fin_counts(id) ON DELETE CASCADE,
  fund_id      INTEGER NOT NULL REFERENCES fin_funds(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  PRIMARY KEY (count_id, fund_id)
);
