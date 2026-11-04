import { OpenAiCompatibleClient } from '../src/llm/openai-llm.client';

describe('OpenAI-compatible LLM client', () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('streams assistant deltas using environment configuration', async () => {
    process.env.LLM_BASE_URL = 'http://llm.test/v1/';
    process.env.LLM_MODEL = 'test-model';
    process.env.LLM_API_KEY = 'secret-key';

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
          ),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    global.fetch = fetchMock;

    const client = new OpenAiCompatibleClient();
    const chunks: string[] = [];

    for await (const chunk of client.stream([
      { role: 'user', content: 'Say hello' },
    ])) {
      chunks.push(chunk);
    }

    expect(chunks).toEqual(['Hel', 'lo']);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://llm.test/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer secret-key',
        }),
        body: expect.stringContaining('"stream":true'),
      }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({
      model: 'test-model',
      stream: true,
    });
  });
});
