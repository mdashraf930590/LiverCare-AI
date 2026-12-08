import React, { createContext, useContext, useState } from 'react';

export const HOSPITAL_DEPARTMENTS = [
  { value: 'all', label: 'All Liver Hospital Units' },
  { value: 'hepatology', label: 'Hepatology' },
  { value: 'gastroenterology', label: 'Gastroenterology' },
  { value: 'liver_surgery', label: 'Liver Surgery & HPB' },
  { value: 'endoscopy', label: 'Endoscopy Suite' },
  { value: 'pathology', label: 'Hepatopathology & Biopsy' },
  { value: 'liver_transplant', label: 'Liver Transplant' },
  { value: 'icu', label: 'Liver ICU' },
  { value: 'post_transplant', label: 'Post-Transplant Clinic' },
];

interface DepartmentContextValue {
  department: string;
  setDepartment: (dept: string) => void;
}

const DepartmentContext = createContext<DepartmentContextValue | null>(null);

export function DepartmentProvider({ children }: { children: React.ReactNode }) {
  const [department, setDepartment] = useState('all');
  return (
    <DepartmentContext.Provider value={{ department, setDepartment }}>
      {children}
    </DepartmentContext.Provider>
  );
}

export function useDepartment() {
  const ctx = useContext(DepartmentContext);
  if (!ctx) throw new Error('useDepartment must be used inside DepartmentProvider');
  return ctx;
}
