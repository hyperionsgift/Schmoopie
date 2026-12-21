import { storage } from '@/lib/firebase';
import { ref, uploadBytes, uploadString, getDownloadURL } from 'firebase/storage';
import { fetchImageAsDataUri } from '@/app/actions/image-search';

/**
 * Uploads either a locally chosen File or an accepted web image URL into Firebase Storage
 * so photos are permanently hosted in the project's bucket and never break from hotlinking.
 */
export async function uploadItemPhoto(options: {
  storageFolder: string;
  photoFile?: File | null;
  webPhotoUrl?: string | null;
}): Promise<string | null> {
  const { storageFolder, photoFile, webPhotoUrl } = options;

  if (photoFile) {
    const safeName = photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileRef = ref(storage, `${storageFolder}/${Date.now()}-${safeName}`);
    const uploadResult = await uploadBytes(fileRef, photoFile);
    return getDownloadURL(uploadResult.ref);
  }

  if (webPhotoUrl) {
    const { dataUri, extension } = await fetchImageAsDataUri(webPhotoUrl);
    const fileRef = ref(storage, `${storageFolder}/${Date.now()}-web.${extension}`);
    const uploadResult = await uploadString(fileRef, dataUri, 'data_url');
    return getDownloadURL(uploadResult.ref);
  }

  return null;
}
