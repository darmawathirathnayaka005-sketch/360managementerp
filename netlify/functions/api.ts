import { handleApiRequest } from '../../server/apiRouter';

export default async (req: Request): Promise<Response> => {
  return handleApiRequest(req);
};
