-- Phase 1 (V2 Redesign): Bill Scan Retry Idempotency Test (Rollback safe)
BEGIN;

DO $$
DECLARE
  v_uid uuid := gen_random_uuid();
  v_fam uuid := gen_random_uuid();
  v_cat1 uuid;
  v_cat2 uuid;
  v_batch uuid := gen_random_uuid();
  v_r1 jsonb;
  v_r2 jsonb;
  v_r3 jsonb;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_uid, 'bill_retry@test.local');
  INSERT INTO public.profiles (id, name) VALUES (v_uid, 'Bill Retry')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam, 'Bill Retry Fam');
  INSERT INTO public.family_members (family_id, user_id, role) VALUES (v_fam, v_uid, 'primary_head');

  SELECT id INTO v_cat1 FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;
  SELECT id INTO v_cat2 FROM public.categories WHERE family_id IS NULL AND name = 'Groceries' LIMIT 1;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  v_r1 := public.save_bill_scan(
    v_batch,
    v_uid::text || '/bill-1.jpg',
    now(),
    500.00,
    500.00,
    false,
    'fp-bill-retry-1',
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat1, 'amount', 300.00, 'note', 'Dinner'),
      jsonb_build_object('category_id', v_cat2, 'amount', 200.00, 'note', 'Milk')
    ),
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat1, 'name', 'Paneer', 'amount', 300.00),
      jsonb_build_object('category_id', v_cat2, 'name', 'Milk', 'amount', 200.00)
    )
  );

  v_r2 := public.save_bill_scan(
    v_batch,
    v_uid::text || '/bill-1.jpg',
    now(),
    500.00,
    500.00,
    false,
    'fp-bill-retry-1',
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat1, 'amount', 300.00, 'note', 'Dinner'),
      jsonb_build_object('category_id', v_cat2, 'amount', 200.00, 'note', 'Milk')
    ),
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat1, 'name', 'Paneer', 'amount', 300.00),
      jsonb_build_object('category_id', v_cat2, 'name', 'Milk', 'amount', 200.00)
    )
  );

  v_r3 := public.save_bill_scan(
    v_batch,
    v_uid::text || '/bill-1.jpg',
    now(),
    500.00,
    500.00,
    false,
    'fp-bill-retry-1',
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat1, 'amount', 300.00, 'note', 'Dinner'),
      jsonb_build_object('category_id', v_cat2, 'amount', 200.00, 'note', 'Milk')
    ),
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat1, 'name', 'Paneer', 'amount', 300.00),
      jsonb_build_object('category_id', v_cat2, 'name', 'Milk', 'amount', 200.00)
    )
  );

  ASSERT (v_r2->>'duplicate')::boolean = true AND (v_r3->>'duplicate')::boolean = true, 'FAIL: retries must return duplicate=true';
  ASSERT (v_r1->>'document_id') = (v_r2->>'document_id') AND (v_r1->>'document_id') = (v_r3->>'document_id'), 'FAIL: document_id mismatch on retry';
  ASSERT (SELECT COUNT(*) FROM public.transactions WHERE user_id = v_uid) = 2, 'FAIL: expected exactly 2 transactions';
  ASSERT (SELECT COUNT(*) FROM public.documents WHERE user_id = v_uid) = 1, 'FAIL: expected exactly 1 document';
  ASSERT (SELECT COUNT(*) FROM public.bill_items WHERE document_id = (v_r1->>'document_id')::uuid) = 2, 'FAIL: expected exactly 2 bill_items';

  RAISE NOTICE 'PASS: Bill scan retry idempotency test passed';
END $$;

ROLLBACK;
