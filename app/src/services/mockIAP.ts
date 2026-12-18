/**
 * Mock IAP service: asks the player to confirm a fake purchase with a native
 * alert. No money changes hands. RevenueCat / StoreKit can replace it behind
 * the same IIAPService interface.
 */
import { Alert } from 'react-native';
import { IAP_PRODUCTS } from '../config/shop';
import type { IAPProductId } from '../store/types';
import type { IAPProduct, IIAPService, PurchaseResult } from './types';

class MockIAPService implements IIAPService {
  readonly products: readonly IAPProduct[] = IAP_PRODUCTS;

  getProduct(productId: IAPProductId): IAPProduct | undefined {
    return this.products.find((p) => p.id === productId);
  }

  purchase(productId: IAPProductId): Promise<PurchaseResult> {
    const product = this.getProduct(productId);
    if (!product) {
      return Promise.resolve({ success: false, productId, error: 'unknown_product' });
    }
    return new Promise<PurchaseResult>((resolve) => {
      Alert.alert(
        'Test satın alması',
        `${product.title} · ${product.priceFormatted}\n\nBu bir prototip: gerçek ödeme alınmaz.`,
        [
          {
            text: 'Vazgeç',
            style: 'cancel',
            onPress: () => resolve({ success: false, productId, cancelled: true }),
          },
          {
            text: 'Satın al',
            onPress: () =>
              resolve({
                success: true,
                productId,
                transactionId: `mock_${Date.now().toString(36)}`,
              }),
          },
        ],
        {
          cancelable: true,
          onDismiss: () => resolve({ success: false, productId, cancelled: true }),
        },
      );
    });
  }
}

export const iapService = new MockIAPService();
