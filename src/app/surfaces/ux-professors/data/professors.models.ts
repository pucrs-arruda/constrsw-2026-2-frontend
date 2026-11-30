export const appointmentLabels = {
  permanent: 'Efetivo',
  substitute: 'Substituto',
  visiting: 'Visitante',
} as const;

export type Appointment = keyof typeof appointmentLabels;

export interface ProfessorFields {
  employeeId: string;
  active: boolean;
  startDate: string;
  appointment: Appointment;
}

export interface ProfessorClass {
  id: string;
  code?: string;
  courseId?: string;
  year: number;
  semester: number;
  professorId: string;
  enabled: boolean;
}

export interface ProfessorRecord extends ProfessorFields {
  _id: string;
  enabled: boolean;
}

export interface Professor extends ProfessorRecord {
  employeeName: string;
  employeeEmail?: string;
  classes: ProfessorClass[];
}
