import { define_content_handler } from '#server/utils/content_error';
import type { Menu } from '@inteyvat-wiki/wiki-contracts/api';
import { read_common } from '#server/utils/read';
import { parse_menu } from '#server/utils/content_boundary';

export default define_content_handler('Failed to fetch menu', async (): Promise<Menu> => {
    const data = await read_common('menu');
    return parse_menu(data);
});
