import { ImageHostingServiceMeta } from '../interface';
import Service from './service';

export default (): ImageHostingServiceMeta => {
  return {
    name: 'Notion',
    icon: 'https://www.notion.so/images/favicon.ico',
    type: 'notion',
    service: Service,
    builtIn: true,
    builtInRemark: 'Notion built-in image hosting (images are uploaded into your Notion workspace).',
  };
};
