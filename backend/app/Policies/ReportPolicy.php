<?php

namespace App\Policies;

use App\Models\Report;
use App\Models\User;

class ReportPolicy
{
    /** Staff may read a report of their unit (admin/leadership: all). Sensitive: Satgas only. */
    public function view(User $user, Report $report): bool
    {
        if ($report->isSensitive()) {
            return $user->role === 'satgas';
        }
        if ($user->seesAllUnits()) {
            return true;
        }
        if ($user->role === 'technician') {
            return $report->assigned_to === $user->id;
        }
        if (in_array($user->role, ['pic', 'unit_head'], true)) {
            return $report->unit_id === null || $report->unit_id === $user->unit_id;
        }

        return false;
    }

    public function update(User $user, Report $report): bool
    {
        if ($user->role === 'leadership') {
            return false;
        }

        return $this->view($user, $report);
    }
}
