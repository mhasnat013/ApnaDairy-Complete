// Post-delivery rating: 5 stars over the existing
// POST /rider/deliveries/{id}/rate endpoint. Callers show this only for
// delivered orders; the backend rejects earlier ratings with 422, so a
// stray tap never rates an active delivery. No card wrapper — the caller
// provides the Card.
import React, { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { rateDelivery } from '../../services/customer/riderService';
import { AppButton } from '../common/AppButton';
import { colors } from '../../theme/colors';
import { friendlyErrorMessage } from '../common/ErrorPopup';

export function RateDelivery({ deliveryId }: { deliveryId: string }): React.JSX.Element {
  const [rating, setRating] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (rating < 1 || rating > 5 || sending) return;
    setSending(true);
    try {
      await rateDelivery(deliveryId, rating);
      setSubmitted(true);
    } catch (e) {
      Alert.alert('Rating failed', friendlyErrorMessage(e, 'Please try again.'));
    } finally {
      setSending(false);
    }
  };

  if (submitted) {
    return (
      <Text style={{ fontSize: 15, color: colors.ink }}>Thanks for your rating.</Text>
    );
  }

  return (
    <View>
      <Text style={{ fontSize: 15, color: colors.ink, marginBottom: 12 }}>
        How was your delivery?
      </Text>
      <View style={{ flexDirection: 'row', columnGap: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <TouchableOpacity
            key={n}
            onPress={() => setRating(n)}
            accessibilityLabel={`Rate ${n} out of 5`}
            style={{
              width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
              backgroundColor: n <= rating ? colors.amber : colors.cream,
              borderWidth: 1, borderColor: colors.amber,
            }}
          >
            <Text style={{ fontSize: 20, color: n <= rating ? colors.ink : colors.sage }}>★</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ marginTop: 16 }}>
        <AppButton
          label={sending ? 'Submitting...' : 'Submit rating'}
          onPress={submit}
          loading={sending}
          disabled={rating === 0}
        />
      </View>
    </View>
  );
}
