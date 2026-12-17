'use client';
import { useId } from 'react';
import { useAdminQuery } from '@/hooks/use-admin';
import { queryString } from '@/services/api-client';
import type { StudentFilters } from '@/types/admin';
import { ErrorState, Field } from './ui/management';

export interface StudentScope {
  institutionId: string;
  course: string;
  cohort: string;
}
export function StudentScopeFilters({
  value,
  onChange,
}: {
  value: StudentScope;
  onChange: (scope: StudentScope) => void;
}) {
  const id = useId();
  const institutions = useAdminQuery<StudentFilters>('/admin/students/filters');
  const options = useAdminQuery<StudentFilters>(
    `/admin/students/filters${queryString({ institutionId: value.institutionId, course: value.course })}`,
    undefined,
    !!value.institutionId,
  );
  const disabled = !value.institutionId || options.isPending || options.isError;
  return (
    <>
      <div className="table-toolbar student-filters">
        <Field label="Institution" htmlFor={`${id}-institution`}>
          <select
            id={`${id}-institution`}
            value={value.institutionId}
            disabled={institutions.isPending || institutions.isError}
            onChange={(event) =>
              onChange({ institutionId: event.target.value, course: '', cohort: '' })
            }
          >
            <option value="">
              {institutions.isPending ? 'Loading institutions...' : 'All institutions'}
            </option>
            {institutions.data?.data.institutions.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {institution.name} ({institution.institutionId})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Course" htmlFor={`${id}-course`}>
          <select
            id={`${id}-course`}
            value={value.course}
            disabled={disabled}
            onChange={(event) => onChange({ ...value, course: event.target.value, cohort: '' })}
          >
            <option value="">
              {!value.institutionId
                ? 'Select an institution first'
                : options.isPending
                  ? 'Loading courses...'
                  : 'All courses'}
            </option>
            {options.data?.data.courses.map((course) => (
              <option key={course.name} value={course.name}>
                {course.name} ({course.studentCount})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Batch / Cohort" htmlFor={`${id}-cohort`}>
          <select
            id={`${id}-cohort`}
            value={value.cohort}
            disabled={disabled}
            onChange={(event) => onChange({ ...value, cohort: event.target.value })}
          >
            <option value="">
              {!value.institutionId
                ? 'Select an institution first'
                : options.isPending
                  ? 'Loading batches...'
                  : 'All batches'}
            </option>
            {options.data?.data.cohorts.map((cohort) => (
              <option key={cohort.name} value={cohort.name}>
                {cohort.name} ({cohort.studentCount})
              </option>
            ))}
          </select>
        </Field>
      </div>
      {institutions.isError && (
        <ErrorState error={institutions.error} retry={() => void institutions.refetch()} />
      )}
      {value.institutionId && options.isError && (
        <ErrorState error={options.error} retry={() => void options.refetch()} />
      )}
    </>
  );
}
