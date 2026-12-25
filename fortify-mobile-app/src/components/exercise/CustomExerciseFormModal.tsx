import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  DeviceEventEmitter,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { usePathname } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/src/contexts/ThemeContext';
import { CATEGORIES, EQUIPMENT_TYPES } from '@/src/constants/exerciseOptions';
import { ACTIVE_MUSCLE_KEYS, getMuscleDisplayName, type MuscleKey } from '@/src/utils/muscleTaxonomy';
import { useExercises } from '@/src/hooks/useExercises';
import { buildExerciseSearchIndex, searchExercises as searchExercisesInIndex } from '@/src/utils/exerciseSearch';
import { saveCustomExercise } from '@/src/services/exerciseService';

/**
 * Create/edit form for custom exercises, opened by the `openCreateExercise` and
 * `openEditExercise` events. It owns its state so typing and route changes don't
 * re-render the tab layout.
 */
export function CustomExerciseFormModal() {
  const { colors } = useTheme();
  const isExercises = usePathname()?.includes('/exercises');
  const themedStyles = {
    chipActive: {
      backgroundColor: colors.accentOverlay,
      borderColor: colors.accent,
    },
    chipTextActive: {
      color: colors.accent,
    },
    modalSave: {
      borderColor: colors.accent,
      backgroundColor: colors.accentOverlay,
    },
    modalSaveText: {
      color: colors.accent,
    },
  };
  const [showAddExerciseModal, setShowAddExerciseModal] = useState(false);
  const [exerciseName, setExerciseName] = useState('');
  const [primaryMuscle, setPrimaryMuscle] = useState('');
  const [secondaryMuscle, setSecondaryMuscle] = useState('');
  const [category, setCategory] = useState('');
  const [equipment, setEquipment] = useState('');
  const [instructions, setInstructions] = useState('');
  const [basedOnQuery, setBasedOnQuery] = useState('');
  const [basedOnExerciseId, setBasedOnExerciseId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState({
    name: false,
    primary: false,
  });
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const nameShake = useRef(new Animated.Value(0)).current;
  const primaryShake = useRef(new Animated.Value(0)).current;
  // The exercise snapshot/search index is sizeable, so only hydrate it when the
  // custom-exercise modal needs its "Based on" search.
  const { exercises: allExercises } = useExercises({ enabled: showAddExerciseModal });

  const canonicalExercises = useMemo(
    () => allExercises.filter((exercise) =>
      exercise.source !== 'custom' &&
      !exercise.canonicalId &&
      !exercise.isHidden &&
      exercise.isCurated
    ),
    [allExercises]
  );

  const basedOnSearchIndex = useMemo(
    () => buildExerciseSearchIndex(canonicalExercises),
    [canonicalExercises]
  );

  const basedOnResults = useMemo(() => {
    if (!basedOnQuery.trim()) return [];
    return searchExercisesInIndex(basedOnQuery, basedOnSearchIndex, {
      includeInstructions: false,
    }).slice(0, 8);
  }, [basedOnQuery, basedOnSearchIndex]);

  const basedOnSelection = useMemo(
    () => canonicalExercises.find((exercise) => exercise.id === basedOnExerciseId) ?? null,
    [canonicalExercises, basedOnExerciseId]
  );

  const resetExerciseForm = () => {
    setExerciseName('');
    setPrimaryMuscle('');
    setSecondaryMuscle('');
    setCategory('');
    setEquipment('');
    setInstructions('');
    setBasedOnQuery('');
    setBasedOnExerciseId(null);
    setEditingExerciseId(null);
  };

  const handleSaveExercise = async () => {
    const missing = {
      name: !exerciseName.trim(),
      primary: !primaryMuscle,
    };
    setFieldErrors(missing);

    const triggerShake = (anim: Animated.Value) => {
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 50, useNativeDriver: true }),
        Animated.timing(anim, { toValue: -1, duration: 50, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 50, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 50, useNativeDriver: true }),
      ]).start();
    };

    if (missing.name || missing.primary) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      if (missing.name) triggerShake(nameShake);
      if (missing.primary) triggerShake(primaryShake);
      return;
    }

    const instructionList = instructions
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const newExercise = {
      id: editingExerciseId ?? `custom-${Date.now()}`,
      name: exerciseName.trim(),
      primaryMuscles: [primaryMuscle],
      secondaryMuscles: secondaryMuscle ? [secondaryMuscle] : [],
      equipment: equipment || 'Bodyweight',
      category: category || 'Strength',
      instructions: instructionList,
      images: [],
      basedOnExerciseId: basedOnExerciseId ?? null,
    };

    try {
      await saveCustomExercise(newExercise);
      DeviceEventEmitter.emit('customExerciseUpsert', newExercise);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setShowAddExerciseModal(false);
      resetExerciseForm();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save custom exercise.';
      Alert.alert('Save failed', message);
      console.warn('Failed to save custom exercise', err);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    }
  };

  // Listen for edit requests from the exercises screen to prefill the modal
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('openEditExercise', (exercise: any) => {
      if (!exercise || !isExercises) return;
      setExerciseName(exercise.name || '');
      setCategory(exercise.category || '');
      setPrimaryMuscle(exercise.primaryMuscles?.[0] || '');
      setSecondaryMuscle(exercise.secondaryMuscles?.[0] || '');
      setEquipment(exercise.equipment || '');
      setInstructions(
        Array.isArray(exercise.instructions)
          ? exercise.instructions.join('\n')
          : exercise.instructions || ''
      );
      setBasedOnExerciseId(exercise.basedOnExerciseId || null);
      setBasedOnQuery('');
      setEditingExerciseId(exercise.id || null);
      setFieldErrors({ name: false, primary: false });
      setShowAddExerciseModal(true);
    });
    return () => sub.remove();
  }, [isExercises]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('openCreateExercise', () => {
      if (!isExercises) return;
      resetExerciseForm();
      setFieldErrors({ name: false, primary: false });
      setShowAddExerciseModal(true);
    });
    return () => sub.remove();
  }, [isExercises]);

  const shakeStyle = (anim: Animated.Value) => ({
    transform: [
      {
        translateX: anim.interpolate({
          inputRange: [-1, 1],
          outputRange: [-6, 6],
        }),
      },
    ],
  });

  // Use centralized exercise option constants
  const optionList = {
    primaryMuscles: [...ACTIVE_MUSCLE_KEYS],
    categories: [...CATEGORIES],
    equipmentTypes: [...EQUIPMENT_TYPES],
  };

  return (
    <Modal transparent visible={showAddExerciseModal} animationType="fade">
      <View style={styles.modalOverlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            setShowAddExerciseModal(false);
            resetExerciseForm();
          }}
        />
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Add Custom Exercise</Text>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.inputLabel}>Name *</Text>
            <Animated.View style={shakeStyle(nameShake)}>
              <TextInput
                style={[
                  styles.textInput,
                  styles.textInputSingle,
                  fieldErrors.name && styles.invalidInput,
                ]}
                placeholder="e.g. Single Arm Cable Row"
                placeholderTextColor={colors.textTertiary}
                value={exerciseName}
                onChangeText={(v) => {
                  setExerciseName(v);
                  if (fieldErrors.name) setFieldErrors(prev => ({ ...prev, name: false }));
                }}
              />
            </Animated.View>

            <Text style={styles.inputLabel}>Category (optional)</Text>
            <View style={styles.chipWrap}>
              {optionList.categories.map((item) => (
                <TouchableOpacity
                  key={item}
                  style={[
                    styles.chip,
                    category === item && themedStyles.chipActive,
                  ]}
                  onPress={() => setCategory(item === category ? '' : item)}
                >
                  <Text style={[
                    styles.chipText,
                    category === item && themedStyles.chipTextActive,
                  ]}>
                    {item}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.inputLabel}>Primary Muscle *</Text>
            <Animated.View style={shakeStyle(primaryShake)}>
              <View style={styles.chipWrap}>
                {optionList.primaryMuscles.map((item) => (
                  <TouchableOpacity
                    key={item}
                    style={[
                      styles.chip,
                      primaryMuscle === item && themedStyles.chipActive,
                      fieldErrors.primary && styles.invalidChip,
                    ]}
                    onPress={() => {
                      setPrimaryMuscle(item);
                      if (fieldErrors.primary) setFieldErrors(prev => ({ ...prev, primary: false }));
                    }}
                  >
                    <Text style={[
                      styles.chipText,
                      primaryMuscle === item && themedStyles.chipTextActive,
                    ]}>
                      {getMuscleDisplayName(item as MuscleKey)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </Animated.View>

            <Text style={styles.inputLabel}>Secondary Muscle (optional)</Text>
            <View style={styles.chipWrap}>
              {optionList.primaryMuscles.map((item) => (
                <TouchableOpacity
                  key={item}
                  style={[styles.chip, secondaryMuscle === item && themedStyles.chipActive]}
                  onPress={() => setSecondaryMuscle(item === secondaryMuscle ? '' : item)}
                >
                  <Text style={[styles.chipText, secondaryMuscle === item && themedStyles.chipTextActive]}>
                    {getMuscleDisplayName(item as MuscleKey)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.inputLabel}>Equipment (optional)</Text>
            <View style={styles.chipWrap}>
              {optionList.equipmentTypes.map((item) => (
                <TouchableOpacity
                  key={item}
                  style={[styles.chip, equipment === item && themedStyles.chipActive]}
                  onPress={() => setEquipment(item === equipment ? '' : item)}
                >
                  <Text style={[styles.chipText, equipment === item && themedStyles.chipTextActive]}>
                    {item}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.inputLabel}>Based on (optional)</Text>
            <View style={styles.basedOnContainer}>
              {basedOnSelection && (
                <View style={styles.basedOnSelectedRow}>
                  <Text style={styles.basedOnSelectedText} numberOfLines={1}>
                    {basedOnSelection.name}
                  </Text>
                  <TouchableOpacity
                    style={styles.basedOnClear}
                    onPress={() => setBasedOnExerciseId(null)}
                  >
                    <Text style={styles.basedOnClearText}>Clear</Text>
                  </TouchableOpacity>
                </View>
              )}
              <TextInput
                style={styles.textInput}
                placeholder="Search a canonical exercise..."
                placeholderTextColor={colors.textTertiary}
                value={basedOnQuery}
                onChangeText={(value) => {
                  setBasedOnQuery(value);
                }}
              />
              {basedOnQuery.trim().length > 0 && (
                <View style={styles.basedOnResults}>
                  {basedOnResults.length === 0 ? (
                    <Text style={styles.basedOnEmpty}>No matches</Text>
                  ) : (
                    basedOnResults.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.basedOnResultRow}
                        onPress={() => {
                          setBasedOnExerciseId(item.id);
                          setBasedOnQuery('');
                          if (!primaryMuscle && item.primaryMuscles?.[0]) {
                            setPrimaryMuscle(item.primaryMuscles[0]);
                          }
                          if (!secondaryMuscle && item.secondaryMuscles?.[0]) {
                            setSecondaryMuscle(item.secondaryMuscles[0]);
                          }
                          if (!equipment && item.equipment) {
                            setEquipment(item.equipment);
                          }
                          if (!category && item.category) {
                            const match = optionList.categories.find(
                              (entry) => entry.toLowerCase() === item.category.toLowerCase()
                            );
                            if (match) setCategory(match);
                          }
                        }}
                      >
                        <Text style={styles.basedOnResultText} numberOfLines={1}>
                          {item.name}
                        </Text>
                        {item.primaryMuscles?.length ? (
                          <Text style={styles.basedOnResultMeta}>
                            {getMuscleDisplayName(item.primaryMuscles[0] as MuscleKey)}
                          </Text>
                        ) : null}
                      </TouchableOpacity>
                    ))
                  )}
                </View>
              )}
            </View>

            <Text style={styles.inputLabel}>Instructions (optional)</Text>
            <TextInput
              style={[styles.textInput, styles.instructionsInput]}
              placeholder="Step-by-step cues"
              placeholderTextColor={colors.textTertiary}
              multiline
              value={instructions}
              onChangeText={setInstructions}
            />
          </ScrollView>

          <View style={styles.modalActions}>
            <TouchableOpacity
              style={[styles.modalActionButton, styles.modalCancel]}
              onPress={() => {
                setShowAddExerciseModal(false);
                resetExerciseForm();
              }}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalActionButton, themedStyles.modalSave]}
              onPress={handleSaveExercise}
            >
              <Text style={[styles.modalSaveText, themedStyles.modalSaveText]}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#24252A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  modalScroll: {
    maxHeight: 500,
  },
  modalScrollContent: {
    paddingBottom: 12,
    gap: 12,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#d1d5db',
  },
  textInput: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#fff',
    fontSize: 14,
    letterSpacing: 0.4,
  },
  textInputSingle: {
    height: 50,
    paddingVertical: 0,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  instructionsInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  basedOnContainer: {
    gap: 8,
  },
  basedOnSelectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  basedOnSelectedText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  basedOnClear: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  basedOnClearText: {
    color: '#e5e7eb',
    fontSize: 12,
    fontWeight: '600',
  },
  basedOnResults: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  basedOnResultRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  basedOnResultText: {
    color: '#f9fafb',
    fontSize: 14,
    fontWeight: '600',
  },
  basedOnResultMeta: {
    color: '#9ca3af',
    fontSize: 12,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  basedOnEmpty: {
    color: '#9ca3af',
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  chipText: {
    color: '#d1d5db',
    fontSize: 13,
    fontWeight: '600',
  },
  invalidInput: {
    borderColor: '#ef4444',
    backgroundColor: 'rgba(239,68,68,0.08)',
  },
  invalidChip: {
    borderColor: '#ef4444',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  modalActionButton: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  modalCancel: {
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  modalCancelText: {
    color: '#d1d5db',
    fontWeight: '700',
  },
  modalSaveText: {
    // color is now dynamic via themedStyles
    fontWeight: '800',
  },
});
