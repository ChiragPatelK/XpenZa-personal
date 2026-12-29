-- XpenZa Phase 2: Seed Default Categories & Common Indian Vendors

INSERT INTO public.categories (family_id, name) VALUES
  (NULL, 'Food'),
  (NULL, 'Groceries'),
  (NULL, 'Fuel'),
  (NULL, 'Travel'),
  (NULL, 'Shopping'),
  (NULL, 'Clothing'),
  (NULL, 'Bills'),
  (NULL, 'Health'),
  (NULL, 'Education'),
  (NULL, 'Entertainment'),
  (NULL, 'Household'),
  (NULL, 'Other')
ON CONFLICT DO NOTHING;

INSERT INTO public.vendors (name, default_category_id)
SELECT v.name, c.id
FROM (VALUES
  ('Swiggy', 'Food'),
  ('Zomato', 'Food'),
  ('Blinkit', 'Groceries'),
  ('Zepto', 'Groceries'),
  ('BigBasket', 'Groceries'),
  ('DMart', 'Groceries'),
  ('IndianOil', 'Fuel'),
  ('HPCL', 'Fuel'),
  ('BPCL', 'Fuel'),
  ('Uber', 'Travel'),
  ('Ola', 'Travel'),
  ('IRCTC', 'Travel'),
  ('Amazon', 'Shopping'),
  ('Flipkart', 'Shopping'),
  ('Myntra', 'Clothing'),
  ('Jio', 'Bills'),
  ('Airtel', 'Bills'),
  ('BESCOM', 'Bills'),
  ('Apollo Pharmacy', 'Health'),
  ('BookMyShow', 'Entertainment')
) AS v(name, category_name)
JOIN public.categories c
  ON c.family_id IS NULL
 AND lower(c.name) = lower(v.category_name)
ON CONFLICT (name) DO NOTHING;
