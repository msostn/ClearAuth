import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AddDoctorForm from '../components/AddDoctorForm';
import * as api from '../api';

vi.mock('../api');
afterEach(() => vi.resetAllMocks());

const renderForm = () => {
  const onAdded = vi.fn();
  render(<AddDoctorForm onAdded={onAdded} onCancel={vi.fn()} />);
  return onAdded;
};
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const fillValid = () => {
  fill('Full name', '  Dr. Nina Patel ');
  fill('Email', 'nina.patel@riverside.test');
  fill('Specialty', 'Cardiology');
  fill('Temporary password', 'Welcome2026');
};

describe('AddDoctorForm', () => {
  it('checks every field before sending anything, and announces it', () => {
    renderForm();
    fill('Temporary password', 'nonumbershere');
    fireEvent.click(screen.getByRole('button', { name: 'Add doctor' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Fix the 4 highlighted fields before continuing.');
    expect(screen.getByText('Use letters and at least one number')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(api.createDoctor).not.toHaveBeenCalled();
  });

  it('sends a trimmed body and reports the new doctor', async () => {
    const doctor = { _id: 'd1', name: 'Dr. Nina Patel', email: 'nina.patel@riverside.test', specialty: 'Cardiology' };
    api.createDoctor.mockResolvedValue({ doctor });
    const onAdded = renderForm();

    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Add doctor' }));

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(doctor));
    expect(api.createDoctor).toHaveBeenCalledWith({
      name: 'Dr. Nina Patel',
      email: 'nina.patel@riverside.test',
      specialty: 'Cardiology',
      password: 'Welcome2026',
    });
  });

  it('shows a taken email under the Email field', async () => {
    api.createDoctor.mockRejectedValue({
      code: 'EMAIL_TAKEN',
      message: 'An account with this email already exists',
      details: [{ field: 'body.email', message: 'An account with this email already exists' }],
    });
    const onAdded = renderForm();

    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Add doctor' }));

    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('An account with this email already exists');
    expect(onAdded).not.toHaveBeenCalled();
  });
});
