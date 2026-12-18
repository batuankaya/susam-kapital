/**
 * Generated art: Gemini image-generator (10) + GPT image tool (10, with
 * Gemini's images as style reference). Originals in assets/art_orijinal.
 * Missing entries fall back to emoji in the UI.
 */
import type { ImageSourcePropType } from 'react-native';
import type { BusinessId } from '../store/types';

export const BUSINESS_ART: Partial<Record<BusinessId, ImageSourcePropType>> = {
  simit: require('../../assets/art/biz_simit.jpg'),
  cay: require('../../assets/art/biz_cay.jpg'),
  doner: require('../../assets/art/biz_doner.jpg'),
  lahmacun: require('../../assets/art/biz_lahmacun.jpg'),
  baklava: require('../../assets/art/biz_baklava.jpg'),
  kafe: require('../../assets/art/biz_kafe.jpg'),
};

export const MANAGER_ART: Partial<Record<BusinessId, ImageSourcePropType>> = {
  simit: require('../../assets/art/mgr_simit.jpg'),
  cay: require('../../assets/art/mgr_cay.jpg'),
  doner: require('../../assets/art/mgr_doner.jpg'),
  lahmacun: require('../../assets/art/mgr_lahmacun.jpg'),
  baklava: require('../../assets/art/mgr_baklava.jpg'),
  kafe: require('../../assets/art/mgr_kafe.jpg'),
};

/** Indexed by CityConfig.index. */
export const CITY_ART: Partial<Record<number, ImageSourcePropType>> = {
  0: require('../../assets/art/city_0.jpg'),
  1: require('../../assets/art/city_1.jpg'),
  2: require('../../assets/art/city_2.jpg'),
  3: require('../../assets/art/city_3.jpg'),
  4: require('../../assets/art/city_4.jpg'),
  5: require('../../assets/art/city_5.jpg'),
};
