-- Negociación de tarifas entre enviador (SHIPPER) y transportista / freelancer (CARRIER).
-- El enviador propone/ajusta el precio; el transportista o chofer freelancer decide si lo acepta.

CREATE TABLE IF NOT EXISTS tariff_negotiations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_request_id uuid NOT NULL REFERENCES shipment_requests(id) ON DELETE CASCADE,
  proposer_role       text NOT NULL CHECK (proposer_role IN ('SHIPPER', 'CARRIER')),
  proposer_id         text COLLATE "C" NOT NULL,
  proposed_price_usd  numeric(14,2) NOT NULL CHECK (proposed_price_usd > 0),
  note                text,
  status              text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tariff_negotiations_shipment
  ON tariff_negotiations (shipment_request_id, status, created_at DESC);
