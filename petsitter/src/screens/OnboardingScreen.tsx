import { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Button, Input, Select, Card, ScreenContainer, Icon } from '../components';
import { useData, useAuth } from '../contexts';
import { showAlert } from '../lib/showAlert';
import { showConfirm } from '../lib/dialogs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../navigation/types';
import type { PetSpecies, OnboardingStep } from '../types';
import { generateId, getCurrentTimestamp } from '../services/DataService';
import { dataService } from '../services';
import { guidePrefillFrom } from '../lib/homeDetails';
import { friendlyError } from '../lib/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'Onboarding'>;

const STEPS: OnboardingStep[] = ['welcome', 'create_pet', 'home', 'create_guide', 'completion'];

const speciesOptions = [
  { label: 'Dog', value: 'dog' },
  { label: 'Cat', value: 'cat' },
  { label: 'Bird', value: 'bird' },
  { label: 'Fish', value: 'fish' },
  { label: 'Reptile', value: 'reptile' },
  { label: 'Rabbit', value: 'rabbit' },
  { label: 'Hamster', value: 'hamster' },
  { label: 'Other', value: 'other' },
];

interface PetFormData {
  name: string;
  species: PetSpecies;
  breed: string;
  age: string;
}

interface GuideFormData {
  title: string;
}

/** The "Your home" step: saved to Home details, not just to the first guide. */
interface HomeFormData {
  ownerName: string;
  ownerPhone: string;
  address: string;
  emergencyName: string;
  emergencyPhone: string;
}

export function OnboardingScreen({ navigation }: Props) {
  const { user } = useAuth();
  const {
    createPet,
    updatePet,
    createGuide,
    updateOnboardingState,
    completeOnboarding,
    onboardingState,
    primaryHouseholdId,
  } = useData();

  const [currentStep, setCurrentStep] = useState<OnboardingStep>(
    onboardingState?.current_step || 'welcome'
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdPetId, setCreatedPetId] = useState<string | undefined>(
    onboardingState?.first_pet_id
  );
  const [createdGuideId, setCreatedGuideId] = useState<string | undefined>(
    onboardingState?.first_guide_id
  );

  // Pet form state
  const [petForm, setPetForm] = useState<PetFormData>({
    name: '',
    species: 'dog',
    breed: '',
    age: '',
  });
  const [petErrors, setPetErrors] = useState<Partial<PetFormData>>({});

  // Guide form state
  const [guideForm, setGuideForm] = useState<GuideFormData>({ title: '' });
  const [homeForm, setHomeForm] = useState<HomeFormData>({
    ownerName: '',
    ownerPhone: '',
    address: '',
    emergencyName: '',
    emergencyPhone: '',
  });
  const [guideErrors, setGuideErrors] = useState<Partial<GuideFormData>>({});

  const currentStepIndex = STEPS.indexOf(currentStep);
  const progress = ((currentStepIndex + 1) / STEPS.length) * 100;

  // Resume-race guard: onboardingState loads asynchronously and can land AFTER
  // this screen mounts (HomeScreen redirects as soon as settings resolve), so
  // the useState initializers above may have captured null. Sync the persisted
  // step/ids once when the state arrives — but never move the step after the
  // user has started navigating, so a stale load can't yank them backwards.
  const hasInteractedRef = useRef(false);
  const hasSyncedResumeRef = useRef(false);

  useEffect(() => {
    if (!onboardingState || hasSyncedResumeRef.current) return;
    hasSyncedResumeRef.current = true;
    // Always recover previously created ids (prevents duplicate creation on
    // resume); only jump to the persisted step if the user hasn't interacted.
    const { first_pet_id, first_guide_id, current_step } = onboardingState;
    if (first_pet_id) setCreatedPetId((prev) => prev ?? first_pet_id);
    if (first_guide_id) setCreatedGuideId((prev) => prev ?? first_guide_id);
    if (!hasInteractedRef.current) setCurrentStep(current_step);
  }, [onboardingState]);

  const goToStep = useCallback(
    async (
      step: OnboardingStep,
      ids?: { first_pet_id?: string; first_guide_id?: string }
    ) => {
      hasInteractedRef.current = true;
      setCurrentStep(step);
      await updateOnboardingState({
        current_step: step,
        completed_steps: STEPS.slice(0, STEPS.indexOf(step)),
        // Callers pass freshly created ids explicitly: the setCreatedPetId /
        // setCreatedGuideId call preceding goToStep hasn't re-rendered yet, so
        // the closured values here can be one update behind (persisting
        // first_pet_id as undefined used to break resume).
        first_pet_id: ids?.first_pet_id ?? createdPetId,
        first_guide_id: ids?.first_guide_id ?? createdGuideId,
      });
    },
    [updateOnboardingState, createdPetId, createdGuideId]
  );

  const handleCreatePet = async () => {
    if (!user) return;

    // Validate
    const errors: Partial<PetFormData> = {};
    if (!petForm.name.trim()) errors.name = 'Name is required';
    setPetErrors(errors);

    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const petFields = {
        name: petForm.name.trim(),
        species: petForm.species,
        breed: petForm.breed.trim() || undefined,
        age: petForm.age ? Number(petForm.age) : undefined,
      };
      if (createdPetId) {
        // The pet already exists (Go Back then Continue, or a resumed
        // session): update it instead of creating a duplicate.
        await updatePet(createdPetId, petFields);
        await goToStep('home', { first_pet_id: createdPetId });
      } else {
        const pet = await createPet({
          user_id: user.id,
          ...petFields,
          feeding_schedule: [],
          medications: [],
          status: 'active',
        });
        setCreatedPetId(pet.id);
        await goToStep('home', { first_pet_id: pet.id });
      }
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to create pet'));
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Save "Your home" to the household's Home details, so the first guide AND
   * every one after it start with it. It used to go into the first guide only,
   * and the second trip started blank.
   */
  const handleSaveHome = async () => {
    const h = {
      ownerName: homeForm.ownerName.trim(),
      ownerPhone: homeForm.ownerPhone.trim(),
      address: homeForm.address.trim(),
      emergencyName: homeForm.emergencyName.trim(),
      emergencyPhone: homeForm.emergencyPhone.trim(),
    };
    const anything = Object.values(h).some(Boolean);
    if (!anything || !primaryHouseholdId) {
      await goToStep('create_guide');
      return;
    }
    setIsSubmitting(true);
    try {
      await dataService.saveHomeDetails(primaryHouseholdId, {
        owners: h.ownerName || h.ownerPhone ? [{ name: h.ownerName, phone: h.ownerPhone }] : [],
        emergency_contacts:
          h.emergencyName || h.emergencyPhone
            ? [
                {
                  id: generateId(),
                  name: h.emergencyName,
                  phone: h.emergencyPhone,
                  relationship: 'Emergency Contact',
                  contact_type: 'personal',
                  is_primary: false,
                },
              ]
            : [],
        home_info: h.address ? { address: h.address } : {},
      });
      await goToStep('create_guide');
    } catch (error: any) {
      showAlert("Couldn't save your home details", friendlyError(error, 'Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateGuide = async () => {
    if (!user || !createdPetId) return;

    // Validate
    const errors: Partial<GuideFormData> = {};
    if (!guideForm.title.trim()) errors.title = 'Title is required';
    setGuideErrors(errors);

    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      // Whatever the home step saved (or nothing, if it was skipped).
      const homeDetails = primaryHouseholdId
        ? await dataService.getHomeDetails(primaryHouseholdId).catch(() => null)
        : null;
      const prefill = guidePrefillFrom(homeDetails);
      const guide = await createGuide({
        user_id: user.id,
        title: guideForm.title.trim(),
        pet_ids: [createdPetId],
        emergency_contacts: prefill.emergency_contacts,
        home_info: prefill.home_info,
      });
      setCreatedGuideId(guide.id);
      await goToStep('completion', { first_guide_id: guide.id });
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to create guide'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleComplete = async () => {
    setIsSubmitting(true);
    try {
      await completeOnboarding();
      navigation.replace('Home');
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to complete onboarding'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleViewGuide = async () => {
    if (!createdGuideId) return;
    setIsSubmitting(true);
    try {
      // Await before navigating: otherwise settings still show onboarding as
      // incomplete and HomeScreen bounces the user back into the wizard.
      await completeOnboarding();
      navigation.replace('GuideDetail', { guideId: createdGuideId });
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to complete onboarding'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // The point of the whole wizard is a guide in the sitter's hands, so the
  // last step offers that, not a trip to the dashboard. Same await-first rule
  // as handleViewGuide: Home would otherwise bounce back into the wizard.
  const handleShareGuide = async () => {
    if (!createdGuideId) return;
    setIsSubmitting(true);
    try {
      await completeOnboarding();
      navigation.replace('ShareGuide', { guideId: createdGuideId });
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to complete onboarding'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = async () => {
    const confirmed = await showConfirm({
      title: 'Skip Onboarding?',
      message: 'You can add pets and guides later from the main menu.',
      confirmLabel: 'Skip',
    });
    if (!confirmed) return;

    try {
      await completeOnboarding();
      navigation.replace('Home');
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to complete onboarding'));
    }
  };

  // Render step content directly (not as components to avoid focus loss)
  const renderStep = () => {
    switch (currentStep) {
      case 'welcome':
        return (
          <View className="flex-1 justify-center items-center px-8">
            <ScreenContainer variant="form" className="items-center">
              <View className="w-24 h-24 bg-secondary-100 rounded-full items-center justify-center mb-6">
                <Icon name="paw" size={60} />
              </View>
              <Text className="text-3xl font-bold text-brown-800 text-center mb-4">
                Welcome to Pawstructions!
              </Text>
              <Text className="text-lg text-tan-600 text-center mb-8">
                Create comprehensive pet care guides for your pet sitters. Let's get started by setting up your first pet and guide.
              </Text>
              <View className="w-full gap-3">
                <Button
                  title="Get Started"
                  onPress={() => goToStep('create_pet')}
                  variant="primary"
                />
                <Button
                  title="Skip for Now"
                  onPress={handleSkip}
                  variant="outline"
                />
              </View>
            </ScreenContainer>
          </View>
        );

      case 'create_pet':
        return (
          <ScrollView className="flex-1 p-4" keyboardShouldPersistTaps="handled">
            <ScreenContainer variant="form">
            <View className="items-center mb-6">
              <View className="w-20 h-20 bg-primary-100 rounded-full items-center justify-center mb-4">
                <Icon name="avatar-dog" size={48} />
              </View>
              <Text className="text-2xl font-bold text-brown-800 text-center">
                Add Your First Pet
              </Text>
              <Text className="text-tan-600 text-center mt-2">
                Tell us about your furry (or scaly) friend
              </Text>
            </View>

            <Card className="mb-4">
              <Input
                label="Pet Name *"
                placeholder="e.g., Buddy, Luna, Max"
                value={petForm.name}
                onChangeText={(v) => {
                  setPetForm((prev) => ({ ...prev, name: v }));
                  if (petErrors.name) setPetErrors((prev) => ({ ...prev, name: undefined }));
                }}
                error={petErrors.name}
              />

              <Select
                label="Species *"
                value={petForm.species}
                options={speciesOptions}
                onValueChange={(v) => setPetForm((prev) => ({ ...prev, species: v as PetSpecies }))}
              />

              <Input
                label="Breed (Optional)"
                placeholder="e.g., Golden Retriever, Siamese"
                value={petForm.breed}
                onChangeText={(v) => setPetForm((prev) => ({ ...prev, breed: v }))}
              />

              <Input
                label="Age in Years (Optional)"
                placeholder="e.g., 3"
                value={petForm.age}
                onChangeText={(v) => setPetForm((prev) => ({ ...prev, age: v }))}
                keyboardType="numeric"
              />
            </Card>

            <Text className="text-sm text-tan-500 text-center mb-4">
              Don't worry - you can add more details like feeding schedules, medications, and vet info later.
            </Text>

            <View className="gap-3 mb-8">
              <Button
                title="Continue"
                onPress={handleCreatePet}
                loading={isSubmitting}
                disabled={isSubmitting}
              />
              <Button
                title="Skip for Now"
                onPress={handleSkip}
                variant="outline"
                disabled={isSubmitting}
              />
            </View>
            </ScreenContainer>
          </ScrollView>
        );

      case 'home':
        return (
          <ScrollView className="flex-1 p-4" keyboardShouldPersistTaps="handled">
            <ScreenContainer variant="form">
            <View className="items-center mb-6">
              <View className="w-20 h-20 bg-secondary-100 rounded-full items-center justify-center mb-4">
                <Icon name="home" size={48} />
              </View>
              <Text className="text-2xl font-bold text-brown-800 text-center">
                Your Home
              </Text>
              <Text className="text-tan-600 text-center mt-2">
                Fill this in once and every guide you make starts with it.
              </Text>
            </View>

            <Card className="mb-4">
              <Input
                label="Your Name"
                placeholder="e.g., Jordan Smith"
                value={homeForm.ownerName}
                onChangeText={(v) => setHomeForm((prev) => ({ ...prev, ownerName: v }))}
                autoCapitalize="words"
              />
              <Input
                label="Your Phone"
                placeholder="(555) 123-4567"
                value={homeForm.ownerPhone}
                onChangeText={(v) => setHomeForm((prev) => ({ ...prev, ownerPhone: v }))}
                keyboardType="phone-pad"
                formatAsPhone
              />
              <Input
                label="Home Address"
                placeholder="123 Main St, City, State"
                value={homeForm.address}
                onChangeText={(v) => setHomeForm((prev) => ({ ...prev, address: v }))}
              />
            </Card>

            <Card className="mb-4">
              <Text className="text-lg font-semibold text-brown-800 mb-4">
                Emergency Contact
              </Text>
              <Input
                label="Contact Name"
                placeholder="e.g., Pat (neighbor)"
                value={homeForm.emergencyName}
                onChangeText={(v) => setHomeForm((prev) => ({ ...prev, emergencyName: v }))}
                autoCapitalize="words"
              />
              <Input
                label="Phone Number"
                placeholder="(555) 123-4567"
                value={homeForm.emergencyPhone}
                onChangeText={(v) => setHomeForm((prev) => ({ ...prev, emergencyPhone: v }))}
                keyboardType="phone-pad"
                formatAsPhone
              />
            </Card>

            <Text className="text-sm text-tan-500 text-center mb-4">
              Wi-Fi, door codes and more contacts can go in Settings, Home details, any time.
            </Text>

            <View className="gap-3 mb-8">
              <Button
                title="Continue"
                onPress={handleSaveHome}
                loading={isSubmitting}
                disabled={isSubmitting}
              />
              <Button
                title="Go Back"
                onPress={() => goToStep('create_pet')}
                variant="outline"
                disabled={isSubmitting}
              />
              <Button
                title="Skip this step"
                onPress={() => goToStep('create_guide')}
                variant="outline"
                disabled={isSubmitting}
              />
            </View>
            </ScreenContainer>
          </ScrollView>
        );

      case 'create_guide':
        return (
          <ScrollView className="flex-1 p-4" keyboardShouldPersistTaps="handled">
            <ScreenContainer variant="form">
            <View className="items-center mb-6">
              <View className="w-20 h-20 bg-secondary-100 rounded-full items-center justify-center mb-4">
                <Icon name="guide" size={48} />
              </View>
              <Text className="text-2xl font-bold text-brown-800 text-center">
                Create Your First Guide
              </Text>
              <Text className="text-tan-600 text-center mt-2">
                Set up a care guide for {petForm.name || 'your pet'}
              </Text>
            </View>

            <Card className="mb-4">
              <Input
                label="Guide Title *"
                placeholder="e.g., Weekend Trip Care, Summer Vacation"
                value={guideForm.title}
                onChangeText={(v) => {
                  setGuideForm((prev) => ({ ...prev, title: v }));
                  if (guideErrors.title) setGuideErrors((prev) => ({ ...prev, title: undefined }));
                }}
                error={guideErrors.title}
              />

            </Card>

            <Text className="text-sm text-tan-500 text-center mb-4">
              Your home details are already in it. You can add schedules and more later.
            </Text>

            <View className="gap-3 mb-8">
              <Button
                title="Create Guide"
                onPress={handleCreateGuide}
                loading={isSubmitting}
                disabled={isSubmitting}
              />
              <Button
                title="Go Back"
                onPress={() => goToStep('home')}
                variant="outline"
                disabled={isSubmitting}
              />
              <Button
                title="Skip for Now"
                onPress={handleSkip}
                variant="outline"
                disabled={isSubmitting}
              />
            </View>
            </ScreenContainer>
          </ScrollView>
        );

      case 'completion':
        return (
          <View className="flex-1 justify-center items-center px-8">
            <ScreenContainer variant="form" className="items-center">
            <View className="w-24 h-24 bg-primary-100 rounded-full items-center justify-center mb-6">
              <Icon name="celebration" size={60} />
            </View>
            <Text accessibilityRole="header" aria-level={1} className="text-3xl font-bold text-secondary-600 text-center mb-4">
              Your guide is ready
            </Text>
            <Text className="text-lg text-brown-700 text-center mb-8">
              {petForm.name ? `${petForm.name}'s care is written down.` : 'Your pet\'s care is written down.'}{' '}
              The next step is getting it to your sitter. You can add more detail any time.
            </Text>

            <Card className="w-full mb-6">
              <View className="flex-row items-center mb-4">
                <View className="w-12 h-12 bg-primary-100 rounded-full items-center justify-center mr-3">
                  <Icon name="check" size={28} />
                </View>
                <View className="flex-1">
                  <Text className="font-semibold text-brown-800">{petForm.name}</Text>
                  <Text className="text-tan-500 text-sm">Pet profile created</Text>
                </View>
              </View>
              <View className="flex-row items-center">
                <View className="w-12 h-12 bg-primary-100 rounded-full items-center justify-center mr-3">
                  <Icon name="check" size={28} />
                </View>
                <View className="flex-1">
                  <Text className="font-semibold text-brown-800">{guideForm.title}</Text>
                  <Text className="text-tan-500 text-sm">Care guide created</Text>
                </View>
              </View>
            </Card>

            <View className="w-full gap-3">
              {createdGuideId ? (
                <>
                  <Button
                    title="Send it to your sitter"
                    icon="share-link"
                    onPress={handleShareGuide}
                    loading={isSubmitting}
                    disabled={isSubmitting}
                  />
                  <Button
                    title="Look over the guide first"
                    onPress={handleViewGuide}
                    variant="outline"
                    disabled={isSubmitting}
                  />
                </>
              ) : null}
              {createdGuideId ? (
                // A quiet way out, not a third equal-weight button.
                <Pressable
                  onPress={handleComplete}
                  disabled={isSubmitting}
                  accessibilityRole="button"
                  style={{ minHeight: 44 }}
                  className="items-center justify-center"
                >
                  <Text className="text-secondary-600 font-semibold underline">Do this later</Text>
                </Pressable>
              ) : (
                <Button title="Go to my pets" onPress={handleComplete} loading={isSubmitting} disabled={isSubmitting} />
              )}
            </View>
            </ScreenContainer>
          </View>
        );

      default:
        return null;
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1"
    >
      <View className="flex-1 bg-cream-200">
        <StatusBar style="dark" />

        {/* Header with Progress */}
        <View className="bg-cream-50 border-b border-tan-200 pt-12 pb-4">
          <ScreenContainer variant="form">
          <Text className="text-center text-lg font-semibold text-brown-800 mb-2">
            Getting started
          </Text>
          <View className="px-4 pt-4">
            <View className="flex-row justify-between mb-2">
              {STEPS.map((step, index) => (
                <View
                  key={step}
                  className={`w-3 h-3 rounded-full ${
                    index <= currentStepIndex ? 'bg-secondary-600' : 'bg-tan-300'
                  }`}
                />
              ))}
            </View>
            <View className="h-1 bg-tan-200 rounded-full overflow-hidden">
              <View
                className="h-full bg-secondary-600 rounded-full"
                style={{ width: `${progress}%` }}
              />
            </View>
            <Text className="text-center text-sm text-tan-500 mt-2">
              Step {currentStepIndex + 1} of {STEPS.length}
            </Text>
          </View>
          </ScreenContainer>
        </View>

        {/* Step Content */}
        {renderStep()}
      </View>
    </KeyboardAvoidingView>
  );
}
