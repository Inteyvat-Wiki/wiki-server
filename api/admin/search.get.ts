import { defineEventHandler, setResponseHeader } from 'h3';
import { authenticate_upload } from '../../utils/upload_auth';
import { search_status } from '../../search/service';
export default defineEventHandler(event => {
    authenticate_upload(event);
    setResponseHeader(event,'cache-control','no-store');
    return search_status();
});
