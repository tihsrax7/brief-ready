import { describe, expect, it } from 'vitest';
import { friendlyAuthError } from '../components/CollabBar';

describe('email sign-in messages', () => {
  it('turns Firebase error codes into plain words', () => {
    expect(friendlyAuthError({ code: 'auth/invalid-credential' })).toMatch(/Email or password is wrong/);
    expect(friendlyAuthError({ code: 'auth/email-already-in-use' })).toMatch(/already has an account/);
    expect(friendlyAuthError({ code: 'auth/api-key-not-valid.-please-pass-a-valid-api-key.' })).toMatch(/not set up correctly/);
    expect(friendlyAuthError(new Error('Firebase: Error (auth/odd).'))).toBe('Sign-in failed. Please try again.');
  });
});
