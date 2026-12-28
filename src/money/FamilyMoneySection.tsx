import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ArrowDownLeft, Banknote, Bell, Check, HandCoins, Send, X } from 'lucide-react-native';
import { BottomSheet, Button, Card, Chip, Input } from '../components';
import { useExpenses } from '../expenses/ExpensesProvider';
import { generateClientUuid } from '../expenses/money';
import { FamilyMemberWithProfile } from '../family/FamilyProvider';
import { useTheme } from '../theme/ThemeProvider';
import {
  addIncome,
  createLoan,
  fetchLoansAndRepayments,
  LoanWithDetails,
  recordLoanRepayment,
  remindLoanBorrower,
  respondToLoan,
  sendAllowance,
} from './familyMoney';

interface Props {
  userId: string;
  myRole: string | null;
  members: FamilyMemberWithProfile[];
  onToast: (msg: string, tone: 'green' | 'red' | 'yellow') => void;
}

export function FamilyMoneySection({ userId, myRole, members, onToast }: Props) {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { refreshExpenses } = useExpenses();

  const [loans, setLoans] = useState<LoanWithDetails[]>([]);
  const [busy, setBusy] = useState(false);

  const [incomeOpen, setIncomeOpen] = useState(false);
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeNote, setIncomeNote] = useState('');

  const [allowanceOpen, setAllowanceOpen] = useState(false);
  const [allowanceRecipient, setAllowanceRecipient] = useState('');
  const [allowanceAmount, setAllowanceAmount] = useState('');
  const [allowanceNote, setAllowanceNote] = useState('');

  const [lendOpen, setLendOpen] = useState(false);
  const [borrowerId, setBorrowerId] = useState('');
  const [loanAmount, setLoanAmount] = useState('');
  const [loanReason, setLoanReason] = useState('');
  const [loanDue, setLoanDue] = useState('');

  const [repayLoan, setRepayLoan] = useState<LoanWithDetails | null>(null);
  const [repayAmount, setRepayAmount] = useState('');

  const incomeOpIdRef = useRef<string | null>(null);
  const allowanceOpIdRef = useRef<string | null>(null);
  const loanOpIdRef = useRef<string | null>(null);
  const repayOpIdRef = useRef<string | null>(null);

  const otherMembers = members.filter((m) => m.user_id !== userId);
  const isHead = myRole === 'primary_head' || myRole === 'co_head';
  const nameOf = (uid: string) =>
    members.find((m) => m.user_id === uid)?.profile_name || 'Member';

  const loadLoans = useCallback(async () => {
    const res = await fetchLoansAndRepayments();
    if (!res.error) setLoans(res.loans);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchLoansAndRepayments().then((res) => {
      if (active && !res.error) setLoans(res.loans);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveIncome = async () => {
    if (busy) return;
    const amt = Number(incomeAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast('Enter a valid income amount', 'red');
      return;
    }
    if (!incomeOpIdRef.current) incomeOpIdRef.current = generateClientUuid();
    setBusy(true);
    try {
      const res = await addIncome({
        amount: amt,
        note: incomeNote,
        clientId: incomeOpIdRef.current,
      });
      if (res.error) onToast(res.error, 'red');
      else {
        incomeOpIdRef.current = null;
        setIncomeOpen(false);
        setIncomeAmount('');
        setIncomeNote('');
        await refreshExpenses();
        onToast('Income recorded', 'green');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendAllowance = async () => {
    if (busy) return;
    const amt = Number(allowanceAmount);
    const recipient = allowanceRecipient || otherMembers[0]?.user_id;
    if (!recipient || !Number.isFinite(amt) || amt <= 0) {
      onToast('Select a member and enter a valid amount', 'red');
      return;
    }
    if (!allowanceOpIdRef.current) allowanceOpIdRef.current = generateClientUuid();
    setBusy(true);
    try {
      const res = await sendAllowance({
        recipientId: recipient,
        amount: amt,
        note: allowanceNote,
        clientId: allowanceOpIdRef.current,
      });
      if (res.error) onToast(res.error, 'red');
      else {
        allowanceOpIdRef.current = null;
        setAllowanceOpen(false);
        setAllowanceAmount('');
        setAllowanceNote('');
        await refreshExpenses();
        onToast('Allowance sent (not counted as spending)', 'green');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLoan = async () => {
    if (busy) return;
    const amt = Number(loanAmount);
    const borrower = borrowerId || otherMembers[0]?.user_id;
    if (!borrower || !Number.isFinite(amt) || amt <= 0) {
      onToast('Select a borrower and enter a valid amount', 'red');
      return;
    }
    if (!loanOpIdRef.current) loanOpIdRef.current = generateClientUuid();
    setBusy(true);
    try {
      const res = await createLoan({
        borrowerId: borrower,
        amount: amt,
        reason: loanReason,
        dueDate: loanDue.trim() || null,
        clientId: loanOpIdRef.current,
      });
      if (res.error) onToast(res.error, 'red');
      else {
        loanOpIdRef.current = null;
        setLendOpen(false);
        setLoanAmount('');
        setLoanReason('');
        setLoanDue('');
        await loadLoans();
        onToast('Loan request sent for borrower approval', 'green');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRespond = async (loanId: string, decision: 'accepted' | 'rejected') => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await respondToLoan(loanId, decision);
      if (res.error) onToast(res.error, 'red');
      else {
        await loadLoans();
        onToast(decision === 'accepted' ? 'Loan accepted' : 'Loan rejected', 'green');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRepay = async () => {
    if (busy || !repayLoan) return;
    const amt = Number(repayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast('Enter a valid repayment amount', 'red');
      return;
    }
    if (!repayOpIdRef.current) repayOpIdRef.current = generateClientUuid();
    setBusy(true);
    try {
      const res = await recordLoanRepayment(repayLoan.id, amt, repayOpIdRef.current);
      if (res.error) onToast(res.error, 'red');
      else {
        repayOpIdRef.current = null;
        setRepayLoan(null);
        setRepayAmount('');
        await loadLoans();
        onToast('Repayment recorded', 'green');
      }
    } finally {
      setBusy(false);
    }
  };

  const whoOwesYou = loans.filter((l) => l.lender_id === userId);
  const youOwe = loans.filter((l) => l.borrower_id === userId);
  const otherFamilyLoans = isHead
    ? loans.filter((l) => l.lender_id !== userId && l.borrower_id !== userId)
    : [];

  return (
    <View style={{ gap: spacing.lg }}>
      <Card tone="surface">
        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Income &amp; Allowance
          </Text>
          <View style={styles.rowGap}>
            <Button
              label="Add Income"
              variant="green"
              icon={<ArrowDownLeft size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => setIncomeOpen(true)}
            />
            {otherMembers.length > 0 ? (
              <Button
                label="Send Allowance"
                variant="blue"
                icon={<Send size={18} color={colors.onAccent} strokeWidth={2.5} />}
                onPress={() => {
                  setAllowanceRecipient(otherMembers[0].user_id);
                  setAllowanceOpen(true);
                }}
              />
            ) : null}
          </View>
        </View>
      </Card>

      <Card tone="surface">
        <View style={{ gap: spacing.md }}>
          <View style={styles.headerBetween}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Lending
            </Text>
            {otherMembers.length > 0 ? (
              <Button
                label="Lend Money"
                variant="primary"
                icon={<HandCoins size={18} color={colors.onAccent} strokeWidth={2.5} />}
                onPress={() => {
                  setBorrowerId(otherMembers[0].user_id);
                  setLendOpen(true);
                }}
              />
            ) : null}
          </View>

          {loans.length === 0 ? (
            <Text style={[styles.muted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              No in-family loans yet. Loans never count as spending or income.
            </Text>
          ) : null}

          {whoOwesYou.length > 0 ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.subTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Who owes you
              </Text>
              {whoOwesYou.map((l) => (
                <Card key={l.id} tone={l.status === 'repaid' ? 'green' : 'yellow'}>
                  <View style={{ gap: spacing.xs }}>
                    <Text style={[styles.itemTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                      {nameOf(l.borrower_id)} · ₹{l.amount.toFixed(2)} ({l.status})
                    </Text>
                    <Text style={[styles.muted, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                      Paid ₹{l.paidAmount.toFixed(2)} · Pending ₹{l.remainingBalance.toFixed(2)}
                      {l.reason ? ` · ${l.reason}` : ''}
                    </Text>
                    {l.status === 'accepted' ? (
                      <View style={styles.rowGap}>
                        <Button
                          label="Part Repay"
                          variant="primary"
                          onPress={() => {
                            setRepayLoan(l);
                            setRepayAmount('');
                          }}
                        />
                        <Button
                          label="Remind"
                          variant="surface"
                          icon={<Bell size={16} color={colors.text} strokeWidth={2.5} />}
                          onPress={async () => {
                            const res = await remindLoanBorrower(l.id);
                            if (res.error) onToast(res.error, 'red');
                            else onToast('Reminder sent', 'green');
                          }}
                        />
                      </View>
                    ) : null}
                  </View>
                </Card>
              ))}
            </View>
          ) : null}

          {youOwe.length > 0 ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.subTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                You owe
              </Text>
              {youOwe.map((l) => (
                <Card key={l.id} tone={l.status === 'repaid' ? 'green' : 'pink'}>
                  <View style={{ gap: spacing.xs }}>
                    <Text style={[styles.itemTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                      To {nameOf(l.lender_id)} · ₹{l.amount.toFixed(2)} ({l.status})
                    </Text>
                    <Text style={[styles.muted, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                      Paid ₹{l.paidAmount.toFixed(2)} · Pending ₹{l.remainingBalance.toFixed(2)}
                      {l.reason ? ` · ${l.reason}` : ''}
                    </Text>
                    {l.status === 'pending' ? (
                      <View style={styles.rowGap}>
                        <Button
                          label="Accept"
                          variant="green"
                          icon={<Check size={16} color={colors.onAccent} strokeWidth={2.5} />}
                          onPress={() => void handleRespond(l.id, 'accepted')}
                        />
                        <Button
                          label="Reject"
                          variant="red"
                          icon={<X size={16} color={colors.onAccent} strokeWidth={2.5} />}
                          onPress={() => void handleRespond(l.id, 'rejected')}
                        />
                      </View>
                    ) : l.status === 'accepted' ? (
                      <Button
                        label="Record Repayment"
                        variant="primary"
                        onPress={() => {
                          setRepayLoan(l);
                          setRepayAmount('');
                        }}
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
            </View>
          ) : null}

          {otherFamilyLoans.length > 0 ? (
            <View style={{ gap: spacing.xs }}>
              <Text style={[styles.subTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Other family loans (Head view)
              </Text>
              {otherFamilyLoans.map((l) => (
                <Text key={l.id} style={[styles.muted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  • {nameOf(l.lender_id)} → {nameOf(l.borrower_id)}: ₹{l.amount.toFixed(2)} (Pending ₹
                  {l.remainingBalance.toFixed(2)}, {l.status})
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </Card>

      <BottomSheet visible={incomeOpen} title="Record Income" onClose={() => setIncomeOpen(false)}>
        <View style={{ gap: spacing.md }}>
          <Input label="Amount (₹)" value={incomeAmount} onChangeText={setIncomeAmount} keyboardType="decimal-pad" placeholder="e.g. 45000" />
          <Input label="Source / Note" value={incomeNote} onChangeText={setIncomeNote} placeholder="e.g. Monthly Salary" />
          <Button label="Save Income" variant="green" fullWidth loading={busy} icon={<Banknote size={18} color={colors.onAccent} strokeWidth={2.5} />} onPress={() => void handleSaveIncome()} />
        </View>
      </BottomSheet>

      <BottomSheet visible={allowanceOpen} title="Send Allowance" onClose={() => setAllowanceOpen(false)}>
        <View style={{ gap: spacing.md }}>
          <View style={styles.rowGap}>
            {otherMembers.map((m) => (
              <Chip key={m.user_id} label={m.profile_name} selected={allowanceRecipient === m.user_id} onPress={() => setAllowanceRecipient(m.user_id)} />
            ))}
          </View>
          <Input label="Amount (₹)" value={allowanceAmount} onChangeText={setAllowanceAmount} keyboardType="decimal-pad" placeholder="e.g. 2000" />
          <Input label="Note (optional)" value={allowanceNote} onChangeText={setAllowanceNote} placeholder="e.g. Weekly pocket money" />
          <Button label="Send Allowance" variant="blue" fullWidth loading={busy} onPress={() => void handleSendAllowance()} />
        </View>
      </BottomSheet>

      <BottomSheet visible={lendOpen} title="Lend Money" onClose={() => setLendOpen(false)}>
        <View style={{ gap: spacing.md }}>
          <View style={styles.rowGap}>
            {otherMembers.map((m) => (
              <Chip key={m.user_id} label={m.profile_name} selected={borrowerId === m.user_id} onPress={() => setBorrowerId(m.user_id)} />
            ))}
          </View>
          <Input label="Amount (₹)" value={loanAmount} onChangeText={setLoanAmount} keyboardType="decimal-pad" placeholder="e.g. 1500" />
          <Input label="Reason (optional)" value={loanReason} onChangeText={setLoanReason} placeholder="e.g. Bike repair" />
          <Input label="Due Date (YYYY-MM-DD, optional)" value={loanDue} onChangeText={setLoanDue} placeholder="2027-01-15" />
          <Button label="Send Loan Request" variant="primary" fullWidth loading={busy} onPress={() => void handleCreateLoan()} />
        </View>
      </BottomSheet>

      <BottomSheet visible={Boolean(repayLoan)} title="Record Repayment" onClose={() => setRepayLoan(null)}>
        {repayLoan ? (
          <View style={{ gap: spacing.md }}>
            <Text style={[styles.muted, { color: colors.text, fontFamily: fonts.medium }]}>
              Remaining balance: ₹{repayLoan.remainingBalance.toFixed(2)}
            </Text>
            <Input label="Repayment Amount (₹)" value={repayAmount} onChangeText={setRepayAmount} keyboardType="decimal-pad" placeholder={String(repayLoan.remainingBalance)} />
            <Button label="Confirm Repayment" variant="green" fullWidth loading={busy} onPress={() => void handleRepay()} />
          </View>
        ) : null}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 18 },
  subTitle: { fontSize: 15, marginTop: 4 },
  itemTitle: { fontSize: 16 },
  muted: { fontSize: 14, lineHeight: 20 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  headerBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
