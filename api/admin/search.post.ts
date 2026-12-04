import { defineEventHandler, setResponseStatus, setResponseHeader } from 'h3';
import { useNitroApp } from 'nitropack/runtime';
import { authenticate_upload } from '../../utils/upload_auth';
import { schedule_search } from '../../search/service';
export default defineEventHandler(event => {
    authenticate_upload(event);
    const app = useNitroApp();
    const scheduled = schedule_search(url => app.localFetch(url),true);
    setResponseStatus(event,202); setResponseHeader(event,'cache-control','no-store');
    return { scheduled };
});
