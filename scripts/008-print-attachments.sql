CREATE TABLE IF NOT EXISTS print_attachments (
  id SERIAL PRIMARY KEY,
  scope VARCHAR(50) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_url TEXT NOT NULL,
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_print_attachments_scope ON print_attachments (scope, created_at DESC);
