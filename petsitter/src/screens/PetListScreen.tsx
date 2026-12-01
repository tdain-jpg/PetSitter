import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Button, Card, PetCard, ScreenHeader, ScreenContainer, Icon, ListSkeleton } from '../components';
import { useData } from '../contexts';
import { COLORS } from '../constants';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<MainStackParamList, 'Pets'>;

export function PetListScreen({ navigation }: Props) {
  const { activePets, loadingPets } = useData();

  const handleAddPet = () => {
    (navigation as any).navigate('PetForm', { mode: 'create' });
  };

  const handlePetPress = (petId: string) => {
    (navigation as any).navigate('PetDetail', { petId });
  };

  if (loadingPets) {
    return (
      // Placeholder cards shaped like the list that is coming, so the
      // screen has its layout from the first frame instead of a spinner.
      <View className="flex-1 bg-cream-200 px-4 pt-12" accessibilityLabel="Loading" aria-busy>
        <ScreenContainer variant="content">
          <ListSkeleton count={4} />
        </ScreenContainer>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />

      <ScreenHeader width="wide"
        title="My Pets"
        backLabel="← Home"
        onBack={() => navigation.navigate('Home')}
        showHome={false}
      />

      <View className="px-4 pt-4">
        <ScreenContainer variant="wide">
          <View className="flex-row justify-between items-center">
            <Text className="text-tan-500">
              {activePets.length} {activePets.length === 1 ? 'pet' : 'pets'}
            </Text>
            <Button
              title="+ Add Pet"
              onPress={handleAddPet}
              variant="primary"
            />
          </View>
        </ScreenContainer>
      </View>

      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16 }}>
        <ScreenContainer variant="wide">
          {activePets.length === 0 ? (
            <Card className="items-center py-8">
              <Icon name="paw" size={60} style={{ marginBottom: 16 }} />
              <Text className="text-xl font-semibold text-brown-800 mb-2">
                No pets yet
              </Text>
              <Text className="text-tan-500 text-center mb-6">
                Add your first pet to get started creating care guides.
              </Text>
              <Button
                title="Add Your First Pet"
                onPress={handleAddPet}
                variant="primary"
              />
            </Card>
          ) : (
            activePets.map((pet) => (
              <PetCard
                key={pet.id}
                pet={pet}
                onPress={() => handlePetPress(pet.id)}
              />
            ))
          )}
        </ScreenContainer>
      </ScrollView>
    </View>
  );
}
