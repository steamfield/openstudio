import { WalkthroughIsland } from '../../../demo';
import { SHAPE_ID, SHAPE_TITLE } from './shape-your-data';
import { type ShapeOptions, useShapeYourData } from './use-shape-your-data';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
export default function ShapeYourData(options: ShapeOptions) {
  return <WalkthroughIsland demoId={SHAPE_ID} title={SHAPE_TITLE} {...useShapeYourData(options)} />;
}
