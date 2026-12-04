import crypto from 'node:crypto';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5000';
const WEBHOOK_SECRET = process.env.GITHUB_WEBHOOK_SECRET || 'placeholder_github_webhook_secret';

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function signPayload(bodyString, secret) {
  return (
    'sha256=' +
    crypto.createHmac('sha256', secret).update(bodyString).digest('hex')
  );
}

async function sendWebhook(event, payload, customHeaders = {}) {
  const bodyString = JSON.stringify(payload);
  const signature = signPayload(bodyString, WEBHOOK_SECRET);
  const deliveryId = customHeaders['x-github-delivery'] || crypto.randomUUID();

  const response = await fetch(`${BASE_URL}/api/webhooks/github`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-github-event': event,
      'x-github-delivery': deliveryId,
      'x-hub-signature-256': signature,
      ...customHeaders,
    },
    body: bodyString,
  });

  const json = await response.json();
  return { status: response.status, body: json, deliveryId };
}

async function runSimulation() {
  console.log('====================================================');
  console.log('   Campus Tracer - Live Pipeline Simulation  ');
  console.log('====================================================\n');

  // 1. Fetch initial platform statistics
  console.log('[1/5] Fetching baseline platform telemetry...');
  const initialStatsRes = await fetch(`${BASE_URL}/api/public/stats`);
  const initialStats = (await initialStatsRes.json()).data;
  console.log('Baseline Stats:', initialStats);

  // 2. Simulate Push Webhook with new commits
  const simulatedSha1 = crypto.randomBytes(20).toString('hex');
  const simulatedSha2 = crypto.randomBytes(20).toString('hex');
  const commitTimestamp = new Date().toISOString();

  console.log(`\n[2/5] Dispatching signed 'push' webhook event with 2 commits...`);
  console.log(`- Commit 1: ${simulatedSha1.slice(0, 7)}: feat(parser): AST syntax tree optimization`);
  console.log(`- Commit 2: ${simulatedSha2.slice(0, 7)}: test(parser): add regression test cases`);

  const pushPayload = {
    ref: 'refs/heads/main',
    after: simulatedSha2,
    repository: {
      id: 1795506326865,
      name: 'compiler-design',
      full_name: 'aaravdev/compiler-design',
      owner: {
        login: 'aaravdev',
      },
    },
    sender: {
      login: 'aaravdev',
    },
    commits: [
      {
        id: simulatedSha1,
        message: 'feat(parser): AST syntax tree optimization',
        timestamp: commitTimestamp,
        url: `https://github.com/aaravdev/compiler-design/commit/${simulatedSha1}`,
        author: {
          name: 'Aarav Mehta',
          email: 'aarav@campus.edu',
        },
      },
      {
        id: simulatedSha2,
        message: 'test(parser): add regression test cases',
        timestamp: commitTimestamp,
        url: `https://github.com/aaravdev/compiler-design/commit/${simulatedSha2}`,
        author: {
          name: 'Aarav Mehta',
          email: 'aarav@campus.edu',
        },
      },
    ],
  };

  const pushResult = await sendWebhook('push', pushPayload);
  console.log(`Response Status: HTTP ${pushResult.status}`);
  console.log(`Response Body:`, pushResult.body);

  if (pushResult.status !== 202) {
    throw new Error(`Push webhook failed with status ${pushResult.status}`);
  }

  // 3. Test Idempotency with exact duplicate delivery ID
  console.log('\n[3/5] Testing Webhook Idempotency (replay attack defense)...');
  const duplicateResult = await sendWebhook('push', pushPayload, {
    'x-github-delivery': pushResult.deliveryId,
  });
  console.log(`Duplicate Delivery HTTP: ${duplicateResult.status}`);
  console.log(`Duplicate Body:`, duplicateResult.body);

  // 4. Simulate Pull Request Event
  console.log(`\n[4/5] Dispatching signed 'pull_request' webhook event (PR #42 opened)...`);
  const prPayload = {
    action: 'opened',
    number: 42,
    pull_request: {
      id: 1042,
      number: 42,
      title: 'feat: add bytecode generator pass',
      state: 'open',
      user: {
        login: 'aaravdev',
      },
    },
    repository: {
      id: 1795506326865,
      name: 'compiler-design',
      full_name: 'aaravdev/compiler-design',
    },
    sender: {
      login: 'aaravdev',
    },
  };

  const prResult = await sendWebhook('pull_request', prPayload);
  console.log(`PR Response HTTP: ${prResult.status}`);
  console.log(`PR Body:`, prResult.body);

  // Allow async pipeline queue to settle
  console.log('\nWaiting 2.5s for async queue ingestion & database upserts...');
  await wait(2500);

  // 5. Fetch updated telemetry statistics
  console.log('\n[5/5] Verifying telemetry impact on public statistics...');
  const updatedStatsRes = await fetch(`${BASE_URL}/api/public/stats`);
  const updatedStats = (await updatedStatsRes.json()).data;
  console.log('Updated Stats:', updatedStats);

  const delta = updatedStats.totalCommits - initialStats.totalCommits;
  console.log(`\nVerified commits delta: +${delta} (Expected at least +2)`);

  if (delta >= 2) {
    console.log('\nSUCCESS: Webhook telemetry ingestion and database pipeline verified!');
  } else {
    console.warn('\nNOTICE: Commits delta lower than expected; check worker queue status.');
  }
}

runSimulation().catch((err) => {
  console.error('Simulation Error:', err);
  process.exit(1);
});
