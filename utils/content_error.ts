import { createError, defineEventHandler, isError, type H3Event } from 'h3';

/** Preserve intentional HTTP responses; log unexpected failures once at the boundary. */
export function content_error(cause: unknown, message: string): never {
    if (isError(cause)) throw cause;
    console.error(message, cause);
    throw createError({ statusCode: 500, message, cause });
}

export function define_content_handler<T>(message: string, read: (event: H3Event) => Promise<T>) {
    return defineEventHandler(async (event): Promise<T> => {
        try { return await read(event); }
        catch (cause) { content_error(cause, message); }
    });
}
