import { describe, expect, it } from 'vitest';

import { fromFormData, serializeCookies, toFormData } from '../src/runtime.js';

describe('toFormData and fromFormData', () => {
  it('round-trips files next to other values', async () => {
    const input = {
      body: {
        caption: 'Rex',
        files: [new File(['a'], 'a.txt', { type: 'text/plain' }), new File(['b'], 'b.txt')],
      },
      path: { petId: 1 },
    };
    const output = fromFormData(toFormData(input));
    expect(output.path).toEqual({ petId: 1 });
    expect(output.body.caption).toBe('Rex');
    expect(output.body.files.map((file) => file.name)).toEqual(['a.txt', 'b.txt']);
    expect(await output.body.files[1]!.text()).toBe('b');
  });

  it('round-trips a file as the whole body', async () => {
    const output = fromFormData(toFormData({ body: new Blob(['raw']) }));
    expect(await output.body.text()).toBe('raw');
  });

  it('rejects anything toFormData did not build', () => {
    expect(() => fromFormData(new FormData())).toThrow('toFormData()');
    expect(() => fromFormData({ body: 1 } as never)).toThrow('toFormData()');
    const form = new FormData();
    form.set('input', '{"body":{"$file":0}}');
    expect(() => fromFormData(form)).toThrow('missing an uploaded file');
  });
});

describe('serializeCookies', () => {
  it('skips missing values and returns undefined when empty', () => {
    expect(serializeCookies({ a: 1, b: undefined, c: false })).toBe('a=1; c=false');
    expect(serializeCookies({ a: undefined })).toBeUndefined();
  });

  it('does not let a value add another cookie or header', () => {
    expect(serializeCookies({ theme: 'x; admin=1\r\nX-Evil: 1' })).toBe(
      'theme=x%3B%20admin%3D1%0D%0AX-Evil%3A%201',
    );
  });
});
