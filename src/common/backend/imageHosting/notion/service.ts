import { ICookieService } from '@/service/common/cookie';
import { IWebRequestService } from '@/service/common/webRequest';
import { IBasicRequestService } from '@/service/common/request';
import { Base64ImageToBlob } from '@/common/blob';
import { generateUuid } from '@web-clipper/shared/lib/uuid';
import axios, { AxiosInstance } from 'axios';
import Container from 'typedi';
import { UploadImageRequest, ImageHostingService } from '../interface';

const origin = 'https://www.notion.so/';

interface NotionUploadFileUrl {
  url: string;
  signedPutUrl: string;
  signedGetUrl?: string;
  signedToken?: string;
}

/**
 * Built-in image host for Notion accounts.
 *
 * Uploads each clipped image into Notion's own file storage via the same
 * private `getUploadFileUrl` endpoint the markdown clip already uses, then
 * rewrites the markdown to point at a Notion-served URL. This keeps images
 * inside Notion (no third-party/public image host required).
 */
export default class NotionImageHostingService implements ImageHostingService {
  private request: AxiosInstance;
  private cookieService: ICookieService;
  private webRequestService: IWebRequestService;

  constructor() {
    this.request = axios.create({
      baseURL: origin,
      timeout: 30000,
      transformResponse: [(data): any => JSON.parse(data)],
      withCredentials: true,
    });
    this.cookieService = Container.get(ICookieService);
    this.webRequestService = Container.get(IWebRequestService);
  }

  getId() {
    return 'notion';
  }

  uploadImage = async ({ data }: UploadImageRequest) => {
    return this.uploadBlob(Base64ImageToBlob(data));
  };

  uploadImageUrl = async (url: string) => {
    const blob = await Container.get(IBasicRequestService).download(url);
    return this.uploadBlob(blob);
  };

  private uploadBlob = async (blob: Blob): Promise<string> => {
    const contentType = blob.type || 'image/png';
    const ext = (contentType.split('/')[1] || 'png').split('+')[0];
    const name = `${generateUuid()}.${ext}`;
    const fileUrl = await this.getUploadFileUrl(name, contentType);
    await axios.put(fileUrl.signedPutUrl, blob, {
      headers: {
        'Content-Type': contentType,
      },
    });
    // Prefer the pre-signed GET URL (fetchable by Notion's importer); fall
    // back to the permanent file URL.
    return fileUrl.signedGetUrl || fileUrl.url;
  };

  private getUploadFileUrl = async (name: string, contentType: string) => {
    return this.postWithCookie<NotionUploadFileUrl>('api/v3/getUploadFileUrl', {
      bucket: 'temporary',
      name,
      contentType,
    });
  };

  /**
   * Modify the cookie when requesting Notion's private API (mirrors the
   * NotionDocumentService cookie-forwarding behaviour).
   */
  private postWithCookie = async <T>(url: string, data?: any): Promise<T> => {
    const cookies = await this.cookieService.getAll({ url: origin });
    const cookieString = cookies.map(o => `${o.name}=${o.value}`).join(';');
    const header = await this.webRequestService.startChangeHeader({
      urls: [`${origin}*`],
      requestHeaders: [
        {
          name: 'cookie',
          value: cookieString,
        },
        {
          name: 'Content-Type',
          value: 'application/json',
        },
      ],
    });
    try {
      const result = await this.request.post<T>(
        await this.webRequestService.changeUrl(url, header),
        data,
        {}
      );
      await this.webRequestService.end(header);
      return result.data;
    } catch (error) {
      await this.webRequestService.end(header);
      throw error;
    }
  };
}
