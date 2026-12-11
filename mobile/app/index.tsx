import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuthStore } from '@/store/authStore';
import Colors from '@/constants/Colors';

export default function IndexRoute() {
  const { isAuthenticated, isProfileCompleted, approvalStatus, onboardingStep, isHydrated } = useAuthStore();

  if (!isHydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background }}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  if (!isProfileCompleted) return <Redirect href="/(auth)/complete-profile" />;
  if (approvalStatus !== 'ACTIVE' || onboardingStep !== 'DONE') return <Redirect href="/(auth)/pending-approval" />;
  return <Redirect href="/(tabs)" />;
}
