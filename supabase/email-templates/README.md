# Branded sign-in emails

Paste each file into Supabase so the emails look like TourneyBirdie instead of
plain Supabase text.

1. Supabase dashboard > Authentication > Emails (left menu) > Templates tab.
2. Click "Confirm signup". Subject: `Confirm your TourneyBirdie account`.
   Open confirm-signup.html in VS Code, select all, copy, and paste it over
   everything in the Message body box. Click Save.
3. Repeat for:
   - "Reset password" - reset-password.html - subject `Reset your TourneyBirdie password`
   - "Magic link" - magic-link.html - subject `Your TourneyBirdie sign-in link`
   - "Change email address" - change-email.html - subject `Confirm your new email`
   - "Invite user" - invite.html - subject `You're invited to TourneyBirdie`
4. Send yourself a password reset from the sign-in page to check one arrives
   looking right.

Do this after setting up real SMTP (Resend) so they don't land in spam.
