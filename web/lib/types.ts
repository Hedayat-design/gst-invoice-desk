export type Fields = Record<string, string | null>;
export type VendorInvoice = {
  id: number;
  filename: string;
  fields: Fields;
  original: Fields;
  status: string;
  flags: string[];
  version: number;
  synthetic: boolean;
  extraction_ms: number;
};
export type VendorQueue = {
  invoices: VendorInvoice[];
  ledger_count: number;
  demo_enabled: boolean;
};
export type Client = {
  id: number;
  name: string;
  email: string;
  address: string;
  currency: string;
};
export type Line = {
  description: string;
  quantity: string;
  unit_price: string;
};
export type BillData = {
  client_id: number;
  client: Client;
  number: string;
  issuer_name: string;
  issuer_address: string;
  issue_date: string;
  due_date: string;
  currency: string;
  items: Line[];
  tax_amount: string;
  notes: string;
  synthetic?: boolean;
};
export type Payment = {
  id: number;
  amount: string;
  paid_on: string;
  reference: string;
  reversed: boolean;
};
export type BillingEvent = {
  at: string;
  actor: string;
  action: string;
  note: string;
};
export type Bill = {
  id: number;
  version: number;
  status: string;
  state: string;
  data: BillData;
  subtotal: string;
  total: string;
  paid: string;
  balance: string;
  overdue: boolean;
  payments: Payment[];
  history?: BillingEvent[];
};
export type Receivables = {
  invoices: Bill[];
  outstanding: Record<string, string>;
};
export type Settings = {
  database: string;
  model: string;
  key_configured: boolean;
  demo_enabled: boolean;
  tracing_configured: boolean;
};
