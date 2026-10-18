import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { StatusChip } from '../../src/components/StatusChip';
import { useAuth } from '../../src/auth/AuthContext';
import {
  ChauffeurJob,
  getCachedJobs,
  saveCachedJobs
} from '../../src/storage/chauffeurOffline';
import { API_BASE_URL } from '../../src/api/client';

type JobFilter = 'all' | 'today' | 'upcoming' | 'completed';

export default function ChauffeurJobsScreen() {
  const { token } = useAuth();
  const router = useRouter();

  const [jobs, setJobs] = useState<ChauffeurJob[]>([]);
  const [filter, setFilter] = useState<JobFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchJobs = useCallback(async () => {
    // Read cache first
    const cached = await getCachedJobs();
    if (cached.length > 0) {
      setJobs(cached);
    }

    if (token) {
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          }
        });
        if (res.ok) {
          const data: ChauffeurJob[] = await res.json();
          setJobs(data);
          await saveCachedJobs(data);
        }
      } catch {
        // keep cache if offline
      }
    }
    setIsLoading(false);
  }, [token]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await fetchJobs();
    setIsRefreshing(false);
  };

  const isToday = (dateStr: string) => {
    const jobDate = new Date(dateStr);
    const today = new Date();
    return (
      jobDate.getDate() === today.getDate() &&
      jobDate.getMonth() === today.getMonth() &&
      jobDate.getFullYear() === today.getFullYear()
    );
  };

  const isUpcoming = (dateStr: string) => {
    const jobDate = new Date(dateStr);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    return jobDate > today;
  };

  const filteredJobs = jobs.filter((job) => {
    if (filter === 'today') return isToday(job.pickup_at);
    if (filter === 'upcoming') return isUpcoming(job.pickup_at) && job.service_status !== 'completed';
    if (filter === 'completed') return job.service_status === 'completed' || job.service_status === 'no_show';
    return true;
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Assigned Manifest"
        subtitle={`${jobs.length} Total Assigned Transfer${jobs.length === 1 ? '' : 's'}`}
        showRoleBadge
      />

      {/* Filter Segment Tabs */}
      <View style={styles.filterRow}>
        {(['all', 'today', 'upcoming', 'completed'] as JobFilter[]).map((f) => {
          const isActive = filter === f;
          return (
            <TouchableOpacity
              key={f}
              onPress={() => setFilter(f)}
              style={[styles.filterTab, isActive && styles.filterTabActive]}
            >
              <Text style={[styles.filterTabText, isActive && styles.filterTabTextActive]}>
                {f.toUpperCase()}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.gold} />
        }
      >
        {isLoading ? (
          <ActivityIndicator size="large" color={colors.gold} style={{ marginVertical: 40 }} />
        ) : filteredJobs.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No Transfers Found</Text>
            <Text style={styles.emptySubtitle}>
              There are no jobs matching the '{filter}' filter.
            </Text>
          </View>
        ) : (
          filteredJobs.map((job) => (
            <TouchableOpacity
              key={job.id}
              style={styles.jobCard}
              onPress={() => router.push(`/(chauffeur)/job/${job.id}`)}
              activeOpacity={0.8}
            >
              <View style={styles.jobHeader}>
                <View>
                  <Text style={styles.jobRef}>REF: {job.booking_reference}</Text>
                  <Text style={styles.jobService}>
                    {job.service_type?.replace('-', ' ').toUpperCase()}
                  </Text>
                </View>
                <StatusChip status={job.service_status as any} />
              </View>

              <Text style={styles.jobTime}>
                📅 {new Date(job.pickup_at).toLocaleTimeString('en-GB', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Europe/London'
                })} London Time • {new Date(job.pickup_at).toLocaleDateString('en-GB')}
              </Text>

              <View style={styles.routeBox}>
                <View style={styles.routeItem}>
                  <Text style={styles.routeDot}>◉</Text>
                  <Text style={styles.routeText} numberOfLines={1}>
                    {job.pickup_address}
                  </Text>
                </View>
                <View style={styles.routeItem}>
                  <Text style={[styles.routeDot, { color: colors.gold }]}>◎</Text>
                  <Text style={styles.routeText} numberOfLines={1}>
                    {job.dropoff_address}
                  </Text>
                </View>
              </View>

              <View style={styles.jobFooter}>
                <Text style={styles.footerPax}>
                  👤 {job.passenger_name} ({job.passengers} Pax)
                </Text>
                <Text style={styles.footerVehicle}>
                  🚘 {job.vehicle_registration || 'CC26 LUX'}
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.charcoal
  },
  content: {
    padding: spacing.gutter,
    paddingBottom: spacing.xxxl
  },
  filterRow: {
    flexDirection: 'row',
    backgroundColor: colors.charcoalCard,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder,
    paddingHorizontal: spacing.gutter,
    paddingVertical: spacing.xs
  },
  filterTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent'
  },
  filterTabActive: {
    borderBottomColor: colors.gold
  },
  filterTabText: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  filterTabTextActive: {
    color: colors.gold
  },
  emptyCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.xl
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.serif,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  emptySubtitle: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    textAlign: 'center'
  },
  jobCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  jobHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs
  },
  jobRef: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 15,
    fontWeight: '700'
  },
  jobService: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '600'
  },
  jobTime: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm
  },
  routeBox: {
    backgroundColor: colors.charcoal,
    borderRadius: 4,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    gap: 4
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  routeDot: {
    color: colors.textSecondary,
    fontSize: 14
  },
  routeText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    flex: 1
  },
  jobFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder,
    paddingTop: spacing.xs,
    marginTop: spacing.xs
  },
  footerPax: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12
  },
  footerVehicle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600'
  }
});
