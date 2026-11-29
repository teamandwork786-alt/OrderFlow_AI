-- Slice 5C: revoking a role (FR "Manage users and roles").
-- Additive. The application role has no DELETE on any table and must never
-- get one (AGENTS 6), yet the Owner and Admin must be able to take a role away.
-- This function is the one controlled way to do that. It removes exactly one
-- (user, role) pair, runs with the owner's rights (SECURITY DEFINER, fixed
-- search_path), and is executable only by the application role (grants.sql).
-- It also protects the business from a lockout: the last Owner cannot lose the
-- Owner role. The caller writes the audit event in the same transaction.

CREATE FUNCTION revoke_user_role(p_user_id uuid, p_role_id varchar) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    removed integer;
BEGIN
    -- Same row lock the customer/staff exclusion trigger takes.
    PERFORM 1 FROM users WHERE id = p_user_id FOR UPDATE;

    IF p_role_id = 'owner' THEN
        -- One Owner change at a time, so two Owners cannot remove each other.
        PERFORM pg_advisory_xact_lock(hashtextextended('orderflow:owner-role', 0));
        IF EXISTS (
            SELECT 1 FROM user_roles WHERE user_id = p_user_id AND role_id = 'owner'
        ) AND (SELECT count(*) FROM user_roles WHERE role_id = 'owner') <= 1 THEN
            RAISE EXCEPTION 'the last Owner cannot lose the Owner role'
                USING ERRCODE = '23514', CONSTRAINT = 'user_roles_last_owner';
        END IF;
    END IF;

    DELETE FROM user_roles WHERE user_id = p_user_id AND role_id = p_role_id;
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed > 0;
END;
$$;

REVOKE ALL ON FUNCTION revoke_user_role(uuid, varchar) FROM PUBLIC;
