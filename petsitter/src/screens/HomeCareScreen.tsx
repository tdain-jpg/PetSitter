import { useState, useEffect } from 'react';
import { safeGoBack } from '../lib/goBack';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Button, Card, Input, Select, SectionHeader, SensitiveValue, ScreenContainer, IconLabel, Icon } from '../components';
import { showAlert } from '../lib/showAlert';
import { useData } from '../contexts';
import { useGuideWithPets } from '../hooks';
import { generateId } from '../services';
import { COLORS } from '../constants';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../navigation/types';
import type {
  Guide,
  HomeCare,
  HomeSystem,
  HomeTask,
  Supply,
  Appliance,
  GuestAmenity,
  HomeSystemType,
  TaskFrequency,
  SupplyCategory,
  HomeTaskCategory,
} from '../types';
import { friendlyError } from '../lib/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'HomeCare'>;

const SYSTEM_TYPES: { label: string; value: HomeSystemType }[] = [
  { label: 'HVAC', value: 'hvac' },
  { label: 'Water Heater', value: 'water_heater' },
  { label: 'Security', value: 'security' },
  { label: 'Sprinkler', value: 'sprinkler' },
  { label: 'Pool', value: 'pool' },
  { label: 'Fireplace', value: 'fireplace' },
  { label: 'Other', value: 'other' },
];

const TASK_FREQUENCIES: { label: string; value: TaskFrequency }[] = [
  { label: 'Daily', value: 'daily' },
  { label: 'Weekly', value: 'weekly' },
  { label: 'As Needed', value: 'as_needed' },
];

const TASK_CATEGORIES: { label: string; value: HomeTaskCategory }[] = [
  { label: 'Plants', value: 'plants' },
  { label: 'Mail', value: 'mail' },
  { label: 'Trash', value: 'trash' },
  { label: 'Cleaning', value: 'cleaning' },
  { label: 'Other', value: 'other' },
];

const SUPPLY_CATEGORIES: { label: string; value: SupplyCategory }[] = [
  { label: 'Pet Food', value: 'pet_food' },
  { label: 'Pet Supplies', value: 'pet_supplies' },
  { label: 'Cleaning', value: 'cleaning' },
  { label: 'Household', value: 'household' },
  { label: 'Other', value: 'other' },
];

export function HomeCareScreen({ navigation, route }: Props) {
  const { guideId } = route.params;
  const { updateGuide } = useData();

  // Resolved rather than looked up in `guides`: that array holds only the
  // caller's own households, so a connected sitter — the person most likely to
  // need the alarm code and the boiler instructions while standing in the
  // house — was answered "Guide not found". canEdit comes from the same place,
  // so every + Add and Delete below is owner-only; a sitter reads.
  const { guide: resolvedGuide, loading: guideLoading, canEdit } = useGuideWithPets(guideId);

  const [guide, setGuide] = useState<Guide | null>(null);
  const [homeCare, setHomeCare] = useState<HomeCare | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form states
  const [showSystemForm, setShowSystemForm] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showSupplyForm, setShowSupplyForm] = useState(false);
  const [showApplianceForm, setShowApplianceForm] = useState(false);
  const [showAmenityForm, setShowAmenityForm] = useState(false);

  const [editingItem, setEditingItem] = useState<any>(null);

  // `guides` is a dependency because a deep-link restore (hard reload of
  // /Main/HomeCare?guideId=...) mounts this screen before DataContext's
  // initial fetch resolves — the lookup must retry once guides arrive.
  useEffect(() => {
    loadData();
  }, [guideId, resolvedGuide]);

  const loadData = async () => {
    setLoading(true);
    try {
      const foundGuide = resolvedGuide;
      if (foundGuide) {
        setGuide(foundGuide);
        setHomeCare(
          foundGuide.home_care || {
            id: generateId(),
            guide_id: guideId,
            systems: [],
            tasks: [],
            supplies: [],
            appliances: [],
            guest_amenities: [],
          }
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const saveHomeCare = async (updated: HomeCare) => {
    if (!guide) return;
    setSaving(true);
    try {
      await updateGuide(guideId, { home_care: updated });
      setHomeCare(updated);
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to save'));
    } finally {
      setSaving(false);
    }
  };

  // System handlers
  const handleAddSystem = (system: Omit<HomeSystem, 'id'>) => {
    if (!homeCare) return;
    const newSystem: HomeSystem = { ...system, id: generateId() };
    const updated = { ...homeCare, systems: [...homeCare.systems, newSystem] };
    saveHomeCare(updated);
    setShowSystemForm(false);
    setEditingItem(null);
  };

  const handleDeleteSystem = (id: string) => {
    if (!homeCare) return;
    const updated = {
      ...homeCare,
      systems: homeCare.systems.filter((s) => s.id !== id),
    };
    saveHomeCare(updated);
  };

  // Task handlers
  const handleAddTask = (task: Omit<HomeTask, 'id'>) => {
    if (!homeCare) return;
    const newTask: HomeTask = { ...task, id: generateId() };
    const updated = { ...homeCare, tasks: [...homeCare.tasks, newTask] };
    saveHomeCare(updated);
    setShowTaskForm(false);
    setEditingItem(null);
  };

  const handleDeleteTask = (id: string) => {
    if (!homeCare) return;
    const updated = {
      ...homeCare,
      tasks: homeCare.tasks.filter((t) => t.id !== id),
    };
    saveHomeCare(updated);
  };

  // Supply handlers
  const handleAddSupply = (supply: Omit<Supply, 'id'>) => {
    if (!homeCare) return;
    const newSupply: Supply = { ...supply, id: generateId() };
    const updated = { ...homeCare, supplies: [...homeCare.supplies, newSupply] };
    saveHomeCare(updated);
    setShowSupplyForm(false);
    setEditingItem(null);
  };

  const handleDeleteSupply = (id: string) => {
    if (!homeCare) return;
    const updated = {
      ...homeCare,
      supplies: homeCare.supplies.filter((s) => s.id !== id),
    };
    saveHomeCare(updated);
  };

  // Appliance handlers
  const handleAddAppliance = (appliance: Omit<Appliance, 'id'>) => {
    if (!homeCare) return;
    const newAppliance: Appliance = { ...appliance, id: generateId() };
    const updated = { ...homeCare, appliances: [...homeCare.appliances, newAppliance] };
    saveHomeCare(updated);
    setShowApplianceForm(false);
    setEditingItem(null);
  };

  const handleDeleteAppliance = (id: string) => {
    if (!homeCare) return;
    const updated = {
      ...homeCare,
      appliances: homeCare.appliances.filter((a) => a.id !== id),
    };
    saveHomeCare(updated);
  };

  // Amenity handlers
  const handleAddAmenity = (amenity: Omit<GuestAmenity, 'id'>) => {
    if (!homeCare) return;
    const newAmenity: GuestAmenity = { ...amenity, id: generateId() };
    const updated = { ...homeCare, guest_amenities: [...homeCare.guest_amenities, newAmenity] };
    saveHomeCare(updated);
    setShowAmenityForm(false);
    setEditingItem(null);
  };

  const handleDeleteAmenity = (id: string) => {
    if (!homeCare) return;
    const updated = {
      ...homeCare,
      guest_amenities: homeCare.guest_amenities.filter((a) => a.id !== id),
    };
    saveHomeCare(updated);
  };

  // Keep spinning while the household guides are still loading — declaring
  // "not found" before the initial fetch resolves would be a false negative.
  if (loading || guideLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200">
        <ActivityIndicator size="large" color={COLORS.secondary} />
      </View>
    );
  }

  if (!guide || !homeCare) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200">
        <Text className="text-xl text-tan-500 mb-4">Guide not found</Text>
        <Button title="Go Back" onPress={() => safeGoBack(navigation)} variant="outline" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />

      {/* Header */}
      <View className="px-4 pt-12 pb-4 bg-cream-50 border-b border-tan-200">
        <ScreenContainer variant="form">
          <View className="flex-row items-center">
            <Button title="Back" back onPress={() => safeGoBack(navigation)} variant="outline" />
          </View>
          <View className="mt-4">
            <Text className="text-2xl font-bold text-brown-800">Home Care</Text>
            <Text className="text-tan-500">{guide.title}</Text>
          </View>
        </ScreenContainer>
      </View>

      <ScrollView className="flex-1 p-4">
        <ScreenContainer variant="form">
        {/* Each SectionHeader keys off its form's visibility: SectionHeader keeps
            its expanded state internally, so remounting it when "+ Add" opens the
            form re-applies defaultExpanded and guarantees the new form is visible
            even if the user had collapsed the section. */}
        {/* Home Systems */}
        <SectionHeader
          key={showSystemForm ? 'systems-form-open' : 'systems'}
          title={`Home Systems (${homeCare.systems.length})`}
          rightAction={canEdit ? { label: '+ Add', onPress: () => setShowSystemForm(true) } : undefined}
        >
          {homeCare.systems.length === 0 ? (
            <Text className="text-tan-500">No home systems added.</Text>
          ) : (
            homeCare.systems.map((system) => (
              <View key={system.id} className="bg-cream-200 rounded-lg p-3 mb-2 border border-tan-200">
                <View className="flex-row justify-between items-start">
                  <View className="flex-1">
                    <Text className="font-medium text-brown-800">{system.name}</Text>
                    <Text className="text-tan-500 text-sm capitalize">{system.type.replace('_', ' ')}</Text>
                    {system.location ? <IconLabel icon="location" size={18} className="text-tan-500 text-sm">{system.location}</IconLabel> : null}
                    {system.instructions ? <Text className="text-tan-600 text-sm mt-1">{system.instructions}</Text> : null}
                  </View>
                  {canEdit && (
                  <Pressable
                    onPress={() => handleDeleteSystem(system.id)}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                    className="px-3"
                    accessibilityRole="button"
                    accessibilityLabel={`Delete system ${system.name}`}
                  >
                    <Text className="text-accent-500 text-sm">Delete</Text>
                  </Pressable>
                  )}
                </View>
              </View>
            ))
          )}

          {showSystemForm && (
            <SystemForm
              onSave={handleAddSystem}
              onCancel={() => {
                setShowSystemForm(false);
                setEditingItem(null);
              }}
            />
          )}
        </SectionHeader>

        {/* Home Tasks */}
        <SectionHeader
          key={showTaskForm ? 'tasks-form-open' : 'tasks'}
          title={`Home Tasks (${homeCare.tasks.length})`}
          rightAction={canEdit ? { label: '+ Add', onPress: () => setShowTaskForm(true) } : undefined}
        >
          {homeCare.tasks.length === 0 ? (
            <Text className="text-tan-500">No home tasks added.</Text>
          ) : (
            homeCare.tasks.map((task) => (
              <View key={task.id} className="bg-cream-200 rounded-lg p-3 mb-2 border border-tan-200">
                <View className="flex-row justify-between items-start">
                  <View className="flex-1">
                    <Text className="font-medium text-brown-800">{task.title}</Text>
                    <Text className="text-tan-500 text-sm capitalize">{task.frequency} • {task.category}</Text>
                    {task.instructions ? <Text className="text-tan-600 text-sm mt-1">{task.instructions}</Text> : null}
                  </View>
                  {canEdit && (
                  <Pressable
                    onPress={() => handleDeleteTask(task.id)}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                    className="px-3"
                    accessibilityRole="button"
                    accessibilityLabel={`Delete task ${task.title}`}
                  >
                    <Text className="text-accent-500 text-sm">Delete</Text>
                  </Pressable>
                  )}
                </View>
              </View>
            ))
          )}

          {showTaskForm && (
            <TaskForm
              onSave={handleAddTask}
              onCancel={() => {
                setShowTaskForm(false);
                setEditingItem(null);
              }}
            />
          )}
        </SectionHeader>

        {/* Supplies */}
        <SectionHeader
          key={showSupplyForm ? 'supplies-form-open' : 'supplies'}
          title={`Supplies (${homeCare.supplies.length})`}
          rightAction={canEdit ? { label: '+ Add', onPress: () => setShowSupplyForm(true) } : undefined}
        >
          {homeCare.supplies.length === 0 ? (
            <Text className="text-tan-500">No supplies added.</Text>
          ) : (
            homeCare.supplies.map((supply) => (
              <View key={supply.id} className="bg-cream-200 rounded-lg p-3 mb-2 border border-tan-200">
                <View className="flex-row justify-between items-start">
                  <View className="flex-1">
                    <Text className="font-medium text-brown-800">{supply.name}</Text>
                    {/* Guarded like every other location row in this file.
                        Unguarded, a supply with no location rendered a location
                        pin pointing at nothing — which is exactly the row a
                        sitter reads when they are looking for where the cat
                        litter is kept. */}
                    {supply.location ? (
                      <IconLabel icon="location" size={18} className="text-tan-500 text-sm">{supply.location}</IconLabel>
                    ) : null}
                    {supply.quantity ? <Text className="text-tan-500 text-sm">Qty: {supply.quantity}</Text> : null}
                  </View>
                  {canEdit && (
                  <Pressable
                    onPress={() => handleDeleteSupply(supply.id)}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                    className="px-3"
                    accessibilityRole="button"
                    accessibilityLabel={`Delete supply ${supply.name}`}
                  >
                    <Text className="text-accent-500 text-sm">Delete</Text>
                  </Pressable>
                  )}
                </View>
              </View>
            ))
          )}

          {showSupplyForm && (
            <SupplyForm
              onSave={handleAddSupply}
              onCancel={() => {
                setShowSupplyForm(false);
                setEditingItem(null);
              }}
            />
          )}
        </SectionHeader>

        {/* Appliances */}
        <SectionHeader
          key={showApplianceForm ? 'appliances-form-open' : 'appliances'}
          title={`Appliances (${homeCare.appliances.length})`}
          rightAction={canEdit ? { label: '+ Add', onPress: () => setShowApplianceForm(true) } : undefined}
        >
          {homeCare.appliances.length === 0 ? (
            <Text className="text-tan-500">No appliances added.</Text>
          ) : (
            homeCare.appliances.map((appliance) => (
              <View key={appliance.id} className="bg-cream-200 rounded-lg p-3 mb-2 border border-tan-200">
                <View className="flex-row justify-between items-start">
                  <View className="flex-1">
                    <Text className="font-medium text-brown-800">{appliance.name}</Text>
                    {appliance.location ? <IconLabel icon="location" size={18} className="text-tan-500 text-sm">{appliance.location}</IconLabel> : null}
                    {appliance.instructions ? <Text className="text-tan-600 text-sm mt-1">{appliance.instructions}</Text> : null}
                  </View>
                  {canEdit && (
                  <Pressable
                    onPress={() => handleDeleteAppliance(appliance.id)}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                    className="px-3"
                    accessibilityRole="button"
                    accessibilityLabel={`Delete appliance ${appliance.name}`}
                  >
                    <Text className="text-accent-500 text-sm">Delete</Text>
                  </Pressable>
                  )}
                </View>
              </View>
            ))
          )}

          {showApplianceForm && (
            <ApplianceForm
              onSave={handleAddAppliance}
              onCancel={() => {
                setShowApplianceForm(false);
                setEditingItem(null);
              }}
            />
          )}
        </SectionHeader>

        {/* Guest Amenities */}
        <SectionHeader
          key={showAmenityForm ? 'amenities-form-open' : 'amenities'}
          title={`Guest Amenities (${homeCare.guest_amenities.length})`}
          rightAction={canEdit ? { label: '+ Add', onPress: () => setShowAmenityForm(true) } : undefined}
        >
          {homeCare.guest_amenities.length === 0 ? (
            <Text className="text-tan-500">No guest amenities added.</Text>
          ) : (
            homeCare.guest_amenities.map((amenity) => (
              <View key={amenity.id} className="bg-cream-200 rounded-lg p-3 mb-2 border border-tan-200">
                <View className="flex-row justify-between items-start">
                  <View className="flex-1">
                    <Text className="font-medium text-brown-800">{amenity.name}</Text>
                    {amenity.location ? <IconLabel icon="location" size={18} className="text-tan-500 text-sm">{amenity.location}</IconLabel> : null}
                    {amenity.password ? (
                      <View className="flex-row items-center mt-1">
                        <Icon name="key" size={18} style={{ marginRight: 6 }} />
                        <SensitiveValue value={amenity.password} label={`${amenity.name} password`} className="text-sm" />
                      </View>
                    ) : null}
                    {amenity.instructions ? <Text className="text-tan-600 text-sm mt-1">{amenity.instructions}</Text> : null}
                  </View>
                  {canEdit && (
                  <Pressable
                    onPress={() => handleDeleteAmenity(amenity.id)}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                    className="px-3"
                    accessibilityRole="button"
                    accessibilityLabel={`Delete amenity ${amenity.name}`}
                  >
                    <Text className="text-accent-500 text-sm">Delete</Text>
                  </Pressable>
                  )}
                </View>
              </View>
            ))
          )}

          {showAmenityForm && (
            <AmenityForm
              onSave={handleAddAmenity}
              onCancel={() => {
                setShowAmenityForm(false);
                setEditingItem(null);
              }}
            />
          )}
        </SectionHeader>
        </ScreenContainer>
      </ScrollView>
    </View>
  );
}

// Inline form components
function SystemForm({
  onSave,
  onCancel,
}: {
  onSave: (system: Omit<HomeSystem, 'id'>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<HomeSystemType>('other');
  const [location, setLocation] = useState('');
  const [instructions, setInstructions] = useState('');

  return (
    <View className="bg-tan-100 rounded-lg p-4 mt-3">
      <Text className="font-semibold text-brown-800 mb-3">Add System</Text>
      <Input label="Name" value={name} onChangeText={setName} placeholder="e.g., Central AC" />
      <Select label="Type" value={type} options={SYSTEM_TYPES} onValueChange={(v) => setType(v as HomeSystemType)} />
      <Input label="Location" value={location} onChangeText={setLocation} placeholder="e.g., Basement" />
      <Input label="Instructions" value={instructions} onChangeText={setInstructions} multiline placeholder="How to operate" />
      <View className="flex-row gap-2 mt-2">
        <Button title="Save" onPress={() => onSave({ name, type, location, instructions })} variant="primary" />
        <Button title="Cancel" onPress={onCancel} variant="outline" />
      </View>
    </View>
  );
}

function TaskForm({
  onSave,
  onCancel,
}: {
  onSave: (task: Omit<HomeTask, 'id'>) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [frequency, setFrequency] = useState<TaskFrequency>('daily');
  const [category, setCategory] = useState<HomeTaskCategory>('other');
  const [instructions, setInstructions] = useState('');

  return (
    <View className="bg-tan-100 rounded-lg p-4 mt-3">
      <Text className="font-semibold text-brown-800 mb-3">Add Task</Text>
      <Input label="Title" value={title} onChangeText={setTitle} placeholder="e.g., Water plants" />
      <Select label="Frequency" value={frequency} options={TASK_FREQUENCIES} onValueChange={(v) => setFrequency(v as TaskFrequency)} />
      <Select label="Category" value={category} options={TASK_CATEGORIES} onValueChange={(v) => setCategory(v as HomeTaskCategory)} />
      <Input label="Instructions" value={instructions} onChangeText={setInstructions} multiline placeholder="How to do it" />
      <View className="flex-row gap-2 mt-2">
        <Button title="Save" onPress={() => onSave({ title, frequency, category, instructions })} variant="primary" />
        <Button title="Cancel" onPress={onCancel} variant="outline" />
      </View>
    </View>
  );
}

function SupplyForm({
  onSave,
  onCancel,
}: {
  onSave: (supply: Omit<Supply, 'id'>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [quantity, setQuantity] = useState('');
  const [category, setCategory] = useState<SupplyCategory>('other');

  return (
    <View className="bg-tan-100 rounded-lg p-4 mt-3">
      <Text className="font-semibold text-brown-800 mb-3">Add Supply</Text>
      <Input label="Name" value={name} onChangeText={setName} placeholder="e.g., Dog food" />
      <Input label="Location" value={location} onChangeText={setLocation} placeholder="e.g., Pantry" />
      <Input label="Quantity" value={quantity} onChangeText={setQuantity} placeholder="e.g., 2 bags" />
      <Select label="Category" value={category} options={SUPPLY_CATEGORIES} onValueChange={(v) => setCategory(v as SupplyCategory)} />
      <View className="flex-row gap-2 mt-2">
        <Button title="Save" onPress={() => onSave({ name, location, quantity, category })} variant="primary" />
        <Button title="Cancel" onPress={onCancel} variant="outline" />
      </View>
    </View>
  );
}

function ApplianceForm({
  onSave,
  onCancel,
}: {
  onSave: (appliance: Omit<Appliance, 'id'>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [instructions, setInstructions] = useState('');

  return (
    <View className="bg-tan-100 rounded-lg p-4 mt-3">
      <Text className="font-semibold text-brown-800 mb-3">Add Appliance</Text>
      <Input label="Name" value={name} onChangeText={setName} placeholder="e.g., Dishwasher" />
      <Input label="Location" value={location} onChangeText={setLocation} placeholder="e.g., Kitchen" />
      <Input label="Instructions" value={instructions} onChangeText={setInstructions} multiline placeholder="How to use" />
      <View className="flex-row gap-2 mt-2">
        <Button title="Save" onPress={() => onSave({ name, location, instructions })} variant="primary" />
        <Button title="Cancel" onPress={onCancel} variant="outline" />
      </View>
    </View>
  );
}

function AmenityForm({
  onSave,
  onCancel,
}: {
  onSave: (amenity: Omit<GuestAmenity, 'id'>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [password, setPassword] = useState('');
  const [instructions, setInstructions] = useState('');

  return (
    <View className="bg-tan-100 rounded-lg p-4 mt-3">
      <Text className="font-semibold text-brown-800 mb-3">Add Amenity</Text>
      <Input label="Name" value={name} onChangeText={setName} placeholder="e.g., Smart TV" />
      <Input label="Location" value={location} onChangeText={setLocation} placeholder="e.g., Living room" />
      <Input label="Password/Code" value={password} onChangeText={setPassword} placeholder="e.g., Netflix password" />
      <Input label="Instructions" value={instructions} onChangeText={setInstructions} multiline placeholder="How to use" />
      <View className="flex-row gap-2 mt-2">
        <Button title="Save" onPress={() => onSave({ name, location, password, instructions })} variant="primary" />
        <Button title="Cancel" onPress={onCancel} variant="outline" />
      </View>
    </View>
  );
}
