import { defineNitroPlugin } from 'nitropack/runtime';
import { with_wiki_data_root, get_wiki_data_release } from '../utils/data_root';
import { setResponseHeader } from 'h3';
import { DATA_RELEASE_HEADER } from '~~/shared/data_release';

export default defineNitroPlugin(app => {
    const handler = app.h3App.handler;
    app.h3App.handler = event => {
        // Admin authenticates before touching publication state or the request body.
        if (event.path.split('?')[0]?.replace(/\/$/, '') === '/api/admin/data') return handler(event);
        return with_wiki_data_root(() => {
            if (event.path.startsWith('/api/')) {
                setResponseHeader(event, DATA_RELEASE_HEADER, get_wiki_data_release());
                setResponseHeader(event, 'cache-control', 'no-cache');
            }
            return handler(event);
        });
    };
});
