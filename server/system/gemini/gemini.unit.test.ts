import { afterEach, describe, expect, mock, setSystemTime, test } from 'bun:test'
import { answerOf } from '~/system/gemini/json-answer'
import { SpendCapReached } from '~/system/gemini/spend-cap'

// The month's grounded calls are counted in Firestore; a unit test counts none.
mock.module('~/system/gemini/repository', () => ({
  countGroundedCall: async () => {},
  findGroundedCalls: async () => 0,
}))

const { billedSearches, generate, requestBodyOf } = await import('~/system/gemini')
type GeminiResponse = import('~/system/gemini').GeminiResponse

const answered = (parts: Partial<GeminiResponse>): GeminiResponse => ({
  candidates: [{ content: { parts: [{ text: '{}' }] } }],
  ...parts,
})

describe('counting the searches a call is billed for', () => {
  test('an ungrounded step never searches, whatever the answer carries', () => {
    const response = answered({
      usageMetadata: { billedToolCalls: [{ tool: 'google_search', successfulToolCallCount: 3 }] },
    })

    expect(billedSearches(response, false)).toBe(0)
  })

  test('the billed count is taken when Gemini reports it', () => {
    const response = answered({
      usageMetadata: { billedToolCalls: [{ tool: 'google_search', successfulToolCallCount: 4 }] },
    })

    expect(billedSearches(response, true)).toBe(4)
  })

  test('several billed tools add up', () => {
    const response = answered({
      usageMetadata: {
        billedToolCalls: [
          { tool: 'google_search', successfulToolCallCount: 2 },
          { tool: 'google_search', successfulToolCallCount: 3 },
        ],
      },
    })

    expect(billedSearches(response, true)).toBe(5)
  })

  test('the queries it ran are the fallback when no billed count came back', () => {
    const response = answered({
      candidates: [
        {
          content: { parts: [{ text: '{}' }] },
          groundingMetadata: { webSearchQueries: ['le nom du vent tome', 'kvothe series order'] },
        },
      ],
      usageMetadata: { promptTokenCount: 100 },
    })

    expect(billedSearches(response, true)).toBe(2)
  })

  test('a grounded call that reports nothing counts as one, never as zero', () => {
    // Gemini drops both fields when it searched while thinking. Zero would be
    // the one answer that is certainly wrong, so the floor is one.
    expect(billedSearches(answered({ usageMetadata: { promptTokenCount: 100 } }), true)).toBe(1)
    expect(billedSearches(answered({}), true)).toBe(1)
  })

  test('a reported zero is treated as no report, not as a free grounded call', () => {
    const response = answered({
      usageMetadata: { billedToolCalls: [{ tool: 'google_search', successfulToolCallCount: 0 }] },
      candidates: [
        { content: { parts: [{ text: '{}' }] }, groundingMetadata: { webSearchQueries: [] } },
      ],
    })

    expect(billedSearches(response, true)).toBe(1)
  })
})

describe('asking for JSON', () => {
  const schema = { type: 'object', properties: { name: { type: 'string' } } }

  test('an ungrounded step uses the API JSON mode, with its schema', () => {
    const body = requestBodyOf({
      step: 'vision',
      parts: [{ text: 'Lis.' }],
      responseSchema: schema,
    })

    expect(body.generationConfig).toEqual({
      responseMimeType: 'application/json',
      responseSchema: schema,
    })
    expect(body.tools).toBeUndefined()
    expect(body.contents[0].parts).toEqual([{ text: 'Lis.' }])
  })

  test('a grounded step asks for its JSON in words, since the API JSON mode answers empty', () => {
    const body = requestBodyOf({
      step: 'catalogue',
      parts: [{ text: 'Cherche.' }],
      responseSchema: schema,
      grounded: true,
    })

    expect(body.generationConfig).toBeUndefined()
    expect(body.tools).toEqual([{ google_search: {} }])
    const [prompt, shape] = body.contents[0].parts
    expect(prompt).toEqual({ text: 'Cherche.' })
    expect(shape).toHaveProperty('text', expect.stringContaining(JSON.stringify(schema)))
  })
})

describe('reading the answer', () => {
  test('a bare JSON object is read as it is', () => {
    expect(answerOf('{"name":"Heretical Fishing"}')).toEqual({ name: 'Heretical Fishing' })
  })

  test('a fenced object is read out of its fence', () => {
    expect(answerOf('```json\n{"name":"Heretical Fishing"}\n```')).toEqual({
      name: 'Heretical Fishing',
    })
  })

  test('words around the object are ignored', () => {
    expect(answerOf('Voici le catalogue :\n{"volumes":[{"title":"Un"}]}\nBonne lecture.')).toEqual({
      volumes: [{ title: 'Un' }],
    })
  })

  test('a stray closing brace after the object is ignored', () => {
    expect(answerOf('{"title":"Tome 5","synopsis":"Un système {caché}."}}')).toEqual({
      title: 'Tome 5',
      synopsis: 'Un système {caché}.',
    })
  })

  test('an object said twice is read once', () => {
    expect(answerOf('{"works":[]}\n{"works":[]}')).toEqual({ works: [] })
  })

  test('a brace inside a string does not close the object', () => {
    expect(answerOf('{"title":"L\\"} fin","n":1} merci')).toEqual({ title: 'L"} fin', n: 1 })
  })

  test('a comment the model left inside the object is dropped', () => {
    expect(
      answerOf('{"works":[{"title":"Fearful","volume":3}]/* L\'unique titre paru {ici}. */}'),
    ).toEqual({ works: [{ title: 'Fearful', volume: 3 }] })
  })

  test('a comment-like run inside a string is kept', () => {
    expect(answerOf('{"title":"A /* B */ C"}')).toEqual({ title: 'A /* B */ C' })
  })

  test('an object left open is still an error', () => {
    expect(() => answerOf('{"works":[')).toThrow()
  })

  test('an answer with no object is an error, not an empty value', () => {
    expect(() => answerOf('Je ne trouve pas cette série.')).toThrow()
  })
})

describe('an answer that cannot be read', () => {
  const globals = globalThis as unknown as Record<string, unknown>
  const saying = (...texts: string[]) => {
    const calls = mock(async () => ({
      candidates: [
        {
          content: {
            parts: [{ text: texts[Math.min(calls.mock.calls.length, texts.length) - 1] }],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 },
    }))
    globals.useRuntimeConfig = () => ({
      googleApiKey: 'key',
      premiumUserIds: '',
      publicBaseUrl: 'https://shiori.test',
    })
    globals.$fetch = calls
    return calls
  }
  const asked = {
    step: 'discover-releases',
    parts: [{ text: 'Cherche.' }],
    responseSchema: {},
    grounded: true,
  }

  afterEach(() => {
    delete globals.useRuntimeConfig
    delete globals.$fetch
  })

  test('is asked once more, and the second answer is the one kept', async () => {
    const calls = saying('{"works":[{"title":"Tome "1""}]}', '{"works":[]}')
    expect((await generate(asked)).value).toEqual({ works: [] })
    expect(calls).toHaveBeenCalledTimes(2)
  })

  test('an empty answer is asked once more too', async () => {
    const calls = saying('', '{"works":[]}')
    expect((await generate(asked)).value).toEqual({ works: [] })
    expect(calls).toHaveBeenCalledTimes(2)
  })

  test('is asked only once more, and then fails with the text it could not read', async () => {
    const calls = saying('{"works":[{"title":"Tome "1""}]}')
    await expect(generate(asked)).rejects.toThrow('Tome "1"')
    expect(calls).toHaveBeenCalledTimes(2)
  })

  test('the unread answer is billed too, so its usage is added to the one kept', async () => {
    saying('{"works":[{"title":"Tome "1""}]}', '{"works":[]}')
    expect((await generate(asked)).usage).toEqual({
      promptTokens: 200,
      outputTokens: 40,
      thinkingTokens: 10,
      searches: 2,
    })
  })

  test('the key travels in a header, never in the URL an error would name', async () => {
    const calls = saying('{"works":[]}')
    await generate(asked)
    const [url, init] = calls.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string> },
    ]
    // Not the key's value: another test file mocks the config module for the whole run.
    expect(url).not.toContain('?')
    expect(Object.keys(init.headers)).toContain('x-goog-api-key')
  })

  test('a readable answer is never asked twice', async () => {
    const calls = saying('{"works":[]}')
    await generate(asked)
    expect(calls).toHaveBeenCalledTimes(1)
  })
})

describe('a call Google could not serve', () => {
  const globals = globalThis as unknown as Record<string, unknown>
  const failing = (...statuses: (number | undefined)[]) => {
    const calls = mock(async () => {
      const status = statuses[calls.mock.calls.length - 1]
      if (status !== undefined) throw Object.assign(new Error(`${status}`), { statusCode: status })
      return { candidates: [{ content: { parts: [{ text: '{"works":[]}' }] } }] }
    })
    globals.useRuntimeConfig = () => ({
      googleApiKey: 'key',
      premiumUserIds: '',
      publicBaseUrl: 'https://shiori.test',
    })
    globals.$fetch = calls
    return calls
  }
  const asked = { step: 'enrich', parts: [{ text: 'Cherche.' }], responseSchema: {} }

  afterEach(() => {
    delete globals.useRuntimeConfig
    delete globals.$fetch
  })

  test('an overloaded model is asked once more, and its second answer kept', async () => {
    const calls = failing(503)
    expect((await generate(asked)).value).toEqual({ works: [] })
    expect(calls).toHaveBeenCalledTimes(2)
  })

  test('is asked only once more, and then fails', async () => {
    const calls = failing(503, 503)
    await expect(generate(asked)).rejects.toThrow('503')
    expect(calls).toHaveBeenCalledTimes(2)
  })

  test('a request Google refused is never asked again', async () => {
    const calls = failing(400)
    await expect(generate(asked)).rejects.toThrow('400')
    expect(calls).toHaveBeenCalledTimes(1)
  })
  describe('once the monthly spending cap is spent', () => {
    // Back in time, so that the pause each test starts is long over for the others.
    afterEach(() => setSystemTime())
    const capped = () =>
      Object.assign(new Error('429 Too Many Requests'), {
        statusCode: 429,
        data: {
          error: {
            code: 429,
            message: 'Your project has exceeded its monthly spending cap. Please go to AI Studio.',
            status: 'RESOURCE_EXHAUSTED',
          },
        },
      })

    test('fails with the one error Sentry groups, and is not asked again', async () => {
      setSystemTime(new Date('2026-01-01T09:00:00Z'))
      const calls = failing()
      calls.mockImplementation(async () => {
        throw capped()
      })

      const failure = await generate(asked).catch((error) => error)

      expect(failure).toBeInstanceOf(SpendCapReached)
      expect(failure.message).toBe('Gemini monthly spending cap reached (429)')
      expect(failure.fingerprint).toEqual(['gemini-spend-cap'])
      expect(calls).toHaveBeenCalledTimes(1)
    })

    test('every call that follows fails at once, without asking Google, for a while', async () => {
      setSystemTime(new Date('2026-01-02T09:00:00Z'))
      const calls = failing()
      calls.mockImplementationOnce(async () => {
        throw capped()
      })

      await expect(generate(asked)).rejects.toBeInstanceOf(SpendCapReached)
      setSystemTime(new Date('2026-01-02T09:14:00Z'))
      await expect(generate(asked)).rejects.toBeInstanceOf(SpendCapReached)
      expect(calls).toHaveBeenCalledTimes(1)

      setSystemTime(new Date('2026-01-02T09:16:00Z'))
      expect((await generate(asked)).value).toEqual({ works: [] })
      expect(calls).toHaveBeenCalledTimes(2)
    })

    test('prepaid credits run out are the cap by another name', async () => {
      setSystemTime(new Date('2026-01-02T12:00:00Z'))
      const calls = failing(402, undefined)

      await expect(generate(asked)).rejects.toThrow('Gemini prepaid credits spent (402)')
      // The pause names what it waits on, or every log after the first says nothing.
      await expect(generate(asked)).rejects.toThrow('Gemini prepaid credits spent (402)')
      expect(calls).toHaveBeenCalledTimes(1)
    })

    test('a 429 that is not the cap is not mistaken for it', async () => {
      setSystemTime(new Date('2026-01-03T09:00:00Z'))
      const calls = failing(429)
      await expect(generate(asked)).rejects.toThrow('429')
      expect(calls).toHaveBeenCalledTimes(1)
      expect((await generate(asked)).value).toEqual({ works: [] })
    })
  })
})

describe('a call made inside a request whose caller holds no Premium', () => {
  const globals = globalThis as { useEvent?: () => unknown }
  afterEach(() => {
    delete globals.useEvent
  })

  test('is refused before anything is sent, an ungrounded step too', async () => {
    globals.useEvent = () => ({ context: { _isSubscriber: async () => false } })
    const sent: unknown[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (...args: unknown[]) => {
      sent.push(args)
      throw new Error('no network in a unit test')
    }) as unknown as typeof fetch
    try {
      const refusal = await generate({
        step: 'kindle-titles',
        parts: [{ text: 'Dune' }],
        responseSchema: {},
      }).catch((error) => error)
      const { isSubscriptionRequired } = await import('~/system/subscriber-gate')
      expect(isSubscriptionRequired(refusal)).toBe(true)
      expect(sent).toEqual([])
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
