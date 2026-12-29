export type FamilyVisibility = 'private_by_default' | 'everyone_sees_all';
export type FamilyRole = 'primary_head' | 'co_head' | 'member';
export type TransactionType = 'expense' | 'income' | 'refund' | 'transfer';
export type TransactionStatus = 'confirmed' | 'flagged' | 'pending_sync';
export type TransferKind = 'allowance' | 'self' | 'card_bill';
export type DocumentType = 'receipt' | 'screenshot' | 'statement';
export type CaptureChannel = 'manual' | 'text' | 'sms' | 'screenshot' | 'bill_scan' | 'statement';
export type LoanStatus = 'pending' | 'accepted' | 'rejected' | 'repaid';
export type ReminderFrequency = 'weekly' | 'monthly' | 'yearly';

export interface Profile {
  id: string;
  name: string;
  phone: string | null;
  created_at: string;
  is_deleted?: boolean;
  deleted_at?: string | null;
}

export interface Family {
  id: string;
  name: string;
  visibility: FamilyVisibility;
  created_at: string;
}

export interface FamilyMember {
  id: string;
  user_id: string;
  family_id: string;
  role: FamilyRole;
  relation: string | null;
  joined_at: string;
  left_at: string | null;
}

export interface FamilyInvite {
  id: string;
  family_id: string;
  code: string;
  expires_at: string;
  created_at: string;
}

export interface Category {
  id: string;
  family_id: string | null;
  name: string;
  icon?: string | null;
  color?: string | null;
}

export interface Vendor {
  id: string;
  name: string;
  default_category_id: string | null;
}

export interface VendorRule {
  id: string;
  family_id: string;
  match_text: string;
  vendor_id: string | null;
  category_id: string;
}

export interface Transaction {
  id: string;
  client_id: string;
  user_id: string;
  family_id: string;
  type: TransactionType;
  amount: number;
  occurred_at: string;
  vendor_id: string | null;
  category_id: string | null;
  payment_method: string | null;
  note: string | null;
  is_private: boolean;
  status: TransactionStatus;
  refund_of_id: string | null;
  merged_into_id?: string | null;
  paid_by?: string | null;
  split_method?: 'none' | 'equal' | 'custom' | null;
  deleted_at: string | null;
  created_at: string;
  is_demo?: boolean;
}

export interface Transfer {
  transaction_id: string;
  recipient_id: string | null;
  kind: TransferKind;
}

export interface DocumentRecord {
  id: string;
  user_id: string;
  type: DocumentType;
  file_path: string;
  created_at: string;
}

export interface BillItem {
  id: string;
  document_id: string;
  transaction_id: string | null;
  name: string;
  amount: number;
}

export interface Capture {
  id: string;
  user_id: string;
  transaction_id: string | null;
  original_transaction_id?: string | null;
  document_id: string | null;
  channel: CaptureChannel;
  raw_text: string | null;
  reference_no: string | null;
  fingerprint: string | null;
  created_at: string;
}

export interface Budget {
  id: string;
  family_id: string;
  member_id: string | null;
  category_id: string;
  month: string;
  amount: number;
}

export interface Loan {
  id: string;
  family_id: string;
  lender_id: string;
  borrower_id: string;
  amount: number;
  reason: string | null;
  due_date: string | null;
  status: LoanStatus;
  created_at: string;
}

export interface LoanRepayment {
  id: string;
  loan_id: string;
  transaction_id: string | null;
  amount: number;
  paid_at: string;
}

export interface BillReminder {
  id: string;
  user_id: string;
  name: string;
  amount: number;
  frequency: ReminderFrequency;
  next_due: string;
}

export interface QuickTemplate {
  id: string;
  user_id: string;
  category_id: string | null;
  label: string;
  amount: number;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  message: string;
  read_at: string | null;
  created_at: string;
}

export interface DeviceToken {
  id: string;
  user_id: string;
  token: string;
}

export interface MonthlySummary {
  id: string;
  user_id: string;
  month: string;
  content: string;
  created_at: string;
}
