# PhishAgent

<img align="right" width="278" src="fishing.svg" alt="A boat fishes for mail: green envelopes swim past, a yellow uncertain envelope is hooked, puzzled over and tossed back for review, and a red suspicious envelope is reeled into the boat" />

**Fishing for scammy mails.**

Catch the clues. Leave the inbox untouched.

[Try the sample catch](#try-it-without-signing-in) · [Connect Gmail](#connect-gmail-for-a-private-test) · [View the animation still](fishing-still.png)

PhishAgent has two views: **Live inbox** for scanning and filtering available email metadata, and **Analyse** for inspecting one result with its verdict, evidence, and limitations. It is read-only and does not send, move, delete, or annotate mail.

## Try it without signing in

![Three fictional sample cases: likely legit, suspected scam, and don’t know. No Gmail sign-in is needed.](sample-catch.png)

From the repository root, start `python -m http.server 8000`, open `http://localhost:8000`, then go to **Live inbox → Try sample cases**. The three fictional cases let you test the dashboard without a Gmail account connection.

| Sample | What the example contains | Outcome |
| --- | --- | --- |
| A · Routine update | A reported authentication pass and no sender/reply-to mismatch | **Likely legit** |
| B · Conflicting signals | A reported authentication failure and a different reply-to domain | **Suspected scam** |
| C · Missing evidence | Not enough authentication information | **Don’t know** |

Click a total to filter the catch, open **Why this label?** to see what it picked up, or select **Analyse** for the full panel. Sample data is cleared after you connect a real account.

## Connect Gmail for a private test

1. In a Google Cloud project you control, enable **Gmail API**. Configure Google Auth Platform for testing and add your Gmail account as a test user.
2. Under **Clients**, create a **Web application** OAuth client. Add the exact address shown in **One-time test setup** under **Authorized JavaScript origins**.
3. Paste only the **Client ID** ending in `.apps.googleusercontent.com` into PhishAgent. Select **Connect Gmail** beside it, approve the Gmail metadata permission in Google's window, and choose **Scan inbox**.

PhishAgent uses only the [Gmail metadata scope](https://developers.google.com/workspace/gmail/api/auth/scopes). Follow [Google’s OAuth setup guide](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) for console details. Public OAuth access requires applicable Google verification, independently of the repository's visibility.

## What happens under the hood

```mermaid
flowchart TD
    Start["Open PhishAgent"] --> Mode{"Choose a mode"}
    Mode -->|Sample cases| Sample["Load three fictional examples<br/>No sign-in needed"]
    Mode -->|Live inbox| Consent{"Approve read-only<br/>Gmail metadata access?"}
    Consent -->|No| Idle["No inbox scan"]
    Consent -->|Yes| Metadata["Select Scan inbox<br/>Read up to 25 messages per page"]
    Sample --> Rules["Apply local rules to available metadata"]
    Metadata --> Rules
    Rules --> Verdict["Assign a mail type and risk label<br/>Likely legit, suspected scam, or don’t know"]
    Verdict --> Inbox["Live inbox: see counts and filter results"]
    Inbox --> Analyse["Analyse: review the verdict, evidence, and limitations"]
```

- Scanning starts with 25 inbox messages. The dashboard reads sender, subject, date, Gmail labels, and selected authentication and reply-to headers.
- Google sign-in and Gmail API calls go directly to Google. The access token and results stay in browser memory; there is no third-party model, token database, or background scanning.
- The dashboard does not render message bodies, follow email links, inspect attachments, or generate emails. Authentication and rules can be wrong; a label is not proof of safety or fraud.
- **Disconnect and clear** clears loaded data and attempts to revoke the grant. Google Account connections is the fallback for removing authorization.

## Run the checks

```sh
node --test dashboard.test.js
```

The suite covers the metadata request boundary, labeled verdicts, displayed reasons, and the no-consent sample mode using inert test data.

## Credits

Original academic project team: [@Navya1801](https://github.com/Navya1801), [@Ash6604](https://github.com/Ash6604), and [@Niirav213](https://github.com/Niirav213). This edition preserves the original two-view interface while using fixed examples and read-only Gmail input. It does not include the original generation tools, datasets, or model artifacts.
