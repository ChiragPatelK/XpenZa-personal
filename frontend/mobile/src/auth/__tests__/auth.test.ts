import { formatAuthError } from '../errors';
import { validateEmail, validateName, validatePassword } from '../validation';

describe('Auth validation helpers', () => {
  it('validates email addresses', () => {
    expect(validateEmail('')).toBe('Email is required');
    expect(validateEmail('not-an-email')).toBe('Enter a valid email address');
    expect(validateEmail('user@example.com')).toBeNull();
  });

  it('validates password length', () => {
    expect(validatePassword('')).toBe('Password is required');
    expect(validatePassword('12345')).toBe('Password must be at least 6 characters');
    expect(validatePassword('123456')).toBeNull();
  });

  it('validates display name', () => {
    expect(validateName('   ')).toBe('Name is required');
    expect(validateName('Aarav')).toBeNull();
  });
});

describe('formatAuthError', () => {
  it('maps thrown network errors to a clear offline message', () => {
    expect(formatAuthError(new TypeError('Network request failed'))).toBe(
      'No internet connection. Check your network and try again.'
    );
    expect(formatAuthError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' })).toBe(
      'No internet connection. Check your network and try again.'
    );
  });

  it('preserves standard auth error messages', () => {
    expect(formatAuthError({ message: 'Invalid login credentials' })).toBe(
      'Invalid login credentials'
    );
  });
});
