const http = require('http');

const PORT = Number(process.env.FAKE_LLM_PORT || 4010);

function plannerResponse(user) {
  const update = user.match(/Update lead\s+"([^"]+)"\s+company\s+to\s+"([^"]+)"/i);

  if (update) {
    return {
      tool_calls: [
        {
          name: 'update_lead',
          arguments: { search: update[1], company: update[2] },
        },
      ],
    };
  }

  const move = user.match(/^Move\s+(.+?)\s+to\s+(.+?)[?.!]*$/i);

  if (move) {
    return {
      tool_calls: [
        {
          name: 'move_opportunity_stage',
          arguments: { search: move[1].trim(), stage_name: move[2].trim() },
        },
      ],
    };
  }

  const find = user.match(/Find CRM leads or deals matching:\s*(.+)$/i);

  if (find) {
    return {
      tool_calls: [
        { name: 'list_leads', arguments: { search: find[1].trim(), limit: 20 } },
      ],
    };
  }

  if (/\bhottest\b|\bhighest[- ]score\b/i.test(user)) {
    return {
      tool_calls: [{ name: 'list_leads', arguments: { limit: 5 } }],
    };
  }

  return { tool_calls: [] };
}

function answerFor(user) {
  if (/hottest|highest[- ]score/i.test(user)) {
    return 'I checked your CRM records. The hottest leads are the ones with the highest deterministic scores.';
  }

  if (/Find CRM leads or deals matching/i.test(user)) {
    return 'I found the matching CRM records. Review the activity panel for the result count.';
  }

  return 'I checked your CRM records and answered using only the supplied data.';
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return sendJson(res, 200, { status: 'ok' });
  }

  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
    return sendJson(res, 404, { error: { message: 'Not found' } });
  }

  try {
    const body = await readBody(req);
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const user = [...messages].reverse().find((message) => message.role === 'user');
    const content = String(user?.content || '');
    const planner = messages.some(
      (message) =>
        message.role === 'system' &&
        String(message.content || '').includes('Choose at most'),
    );
    const text = planner
      ? JSON.stringify(plannerResponse(content))
      : answerFor(content);

    if (body.stream) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
      );
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    sendJson(res, 200, {
      id: 'fake-completion',
      object: 'chat.completion',
      model: body.model || 'fake-model',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: text },
          finish_reason: 'stop',
        },
      ],
    });
  } catch {
    sendJson(res, 500, { error: { message: 'Fake LLM failure' } });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`fake LLM listening on ${PORT}`);
});
