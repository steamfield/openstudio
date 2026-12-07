import { WalkthroughIsland } from '../../../demo/react/WalkthroughIsland';
import { UPLOAD_FILE_ID, UPLOAD_FILE_TITLE } from './upload-a-file';
import { type UploadFileOptions, useUploadFile } from './use-upload-a-file';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';

export default function UploadAFile(options: UploadFileOptions) {
  return (
    <WalkthroughIsland
      demoId={UPLOAD_FILE_ID}
      title={UPLOAD_FILE_TITLE}
      {...useUploadFile(options)}
    />
  );
}
