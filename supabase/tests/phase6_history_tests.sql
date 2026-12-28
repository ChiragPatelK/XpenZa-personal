-- XpenZa Phase 6: Merge/Split, Private Masking & Owner-Only Action Tests (PASS/FAIL, rolled back)
-- Run in Supabase SQL Editor after 0008_merge_split_categories.sql.

BEGIN;

DO $$
DECLARE
  v_head uuid := '11111111-1111-1111-1111-111111111111';
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_family uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_cat_fuel uuid;
  v_tx1 public.transactions%ROWTYPE;
  v_tx2 public.transactions%ROWTYPE;
  v_doc_id uuid := '99999999-9999-9999-9999-999999999999';
  v_cap2_id uuid;
  v_restored_id uuid;
  v_count int;
  v_cat_out uuid;
  v_note_out text;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_head, 'p6_head@test.local'),
    (v_member, 'p6_member@test.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, name) VALUES
    (v_head, 'Head'),
    (v_member, 'Member')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.families (id, name, visibility)
  VALUES (v_family, 'Phase 6 Family', 'everyone_sees_all');

  INSERT INTO public.family_members (user_id, family_id, role) VALUES
    (v_head, v_family, 'primary_head'),
    (v_member, v_family, 'member');

  SELECT id INTO v_cat_fuel FROM public.categories WHERE family_id IS NULL AND name = 'Fuel' LIMIT 1;

  -- Member creates two duplicate expenses + a bill_item on tx2
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);

  v_tx1 := public.save_manual_expense(
    gen_random_uuid(), 250.00, v_cat_fuel, now(), 'UPI', 'Petrol', false
  );
  v_tx2 := public.save_manual_expense(
    gen_random_uuid(), 250.00, v_cat_fuel, now(), 'UPI', 'Petrol dup', true
  );

  SELECT id INTO v_cap2_id FROM public.captures WHERE transaction_id = v_tx2.id LIMIT 1;
  INSERT INTO public.documents (id, user_id, type, file_path)
  VALUES (v_doc_id, v_member, 'receipt', v_member::text || '/p6-receipt.jpg');
  INSERT INTO public.bill_items (document_id, transaction_id, name, amount)
  VALUES (v_doc_id, v_tx2.id, 'Petrol', 250.00);

  -- 4. Head CANNOT merge, split, approve, or reject Member's transactions
  PERFORM set_config('request.jwt.claim.sub', v_head::text, true);
  BEGIN
    PERFORM public.merge_transactions(v_tx1.id, v_tx2.id);
    RAISE EXCEPTION 'FAIL: Head should not be able to merge Member transactions';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: non-owner blocked from merge_transactions';
  END;

  UPDATE public.transactions SET status = 'confirmed', category_id = v_cat_fuel WHERE id = v_tx2.id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  ASSERT v_count = 0, 'FAIL: Head was able to recategorize/approve Member transaction';
  RAISE NOTICE 'PASS: non-owner blocked from approve/reject/recategorize';

  -- 2. Head sees NULL category and note on Member's private tx2 (cannot match by category/note)
  SELECT category_id, note INTO v_cat_out, v_note_out
  FROM public.visible_transactions()
  WHERE id = v_tx2.id;
  ASSERT v_cat_out IS NULL AND v_note_out IS NULL,
    'FAIL: private category/note leaked in visible_transactions';
  RAISE NOTICE 'PASS: private entry hides category and note from search/filters';

  -- 1. Member merges tx2 into tx1, then splits capture back -> tx2 + bill_item restored!
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  PERFORM public.merge_transactions(v_tx1.id, v_tx2.id);

  SELECT count(*) INTO v_count FROM public.transactions WHERE id = v_tx2.id AND deleted_at IS NOT NULL;
  ASSERT v_count = 1, 'FAIL: merged tx2 was not soft-deleted';
  SELECT count(*) INTO v_count FROM public.captures WHERE id = v_cap2_id AND transaction_id = v_tx1.id;
  ASSERT v_count = 1, 'FAIL: capture was not moved to kept tx1';
  SELECT count(*) INTO v_count FROM public.bill_items WHERE document_id = v_doc_id AND transaction_id = v_tx1.id;
  ASSERT v_count = 1, 'FAIL: bill_item was not moved to kept tx1';
  RAISE NOTICE 'PASS: atomic merge moved capture and bill_item and soft-deleted tx2';

  v_restored_id := public.split_transaction(v_tx1.id, v_cap2_id);
  ASSERT v_restored_id = v_tx2.id, 'FAIL: split did not restore original tx2 id';
  SELECT count(*) INTO v_count FROM public.transactions WHERE id = v_tx2.id AND deleted_at IS NULL;
  ASSERT v_count = 1, 'FAIL: split did not clear deleted_at on tx2';
  SELECT count(*) INTO v_count FROM public.bill_items WHERE document_id = v_doc_id AND transaction_id = v_tx2.id;
  ASSERT v_count = 1, 'FAIL: split did not restore bill_item to tx2';
  RAISE NOTICE 'PASS: reversible split restored original tx2, capture, and bill_item';

  RESET ROLE;
  RAISE NOTICE 'ALL PHASE 6 HISTORY TESTS PASSED';
END $$;

ROLLBACK;
