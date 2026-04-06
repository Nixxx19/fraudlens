CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY,
    user_id VARCHAR(100),
    amount DECIMAL(12,2),
    merchant VARCHAR(200),
    category VARCHAR(100),
    location VARCHAR(200),
    ip_address VARCHAR(45),
    device_id VARCHAR(200),
    fraud_score DECIMAL(5,4),
    is_fraud BOOLEAN,
    decision VARCHAR(20),
    shap_values JSONB,
    features JSONB,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_decision ON transactions(decision);
CREATE INDEX IF NOT EXISTS idx_transactions_is_fraud ON transactions(is_fraud);
CREATE INDEX IF NOT EXISTS idx_transactions_fraud_score ON transactions(fraud_score);
