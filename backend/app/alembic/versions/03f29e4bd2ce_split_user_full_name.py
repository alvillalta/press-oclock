"""split user full_name into first_name and last_name

Revision ID: 03f29e4bd2ce
Revises: 2919760e281d
Create Date: 2026-12-08 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
import sqlmodel.sql.sqltypes


# revision identifiers, used by Alembic.
revision = '03f29e4bd2ce'
down_revision = '2919760e281d'
branch_labels = None
depends_on = None


# Escrita a mano: autogenerate solo añadiría y borraría columnas, perdiendo los nombres existentes.
# La primera palabra pasa a ser el nombre y el resto los apellidos; un nombre compuesto
# quedará mal repartido y se corrige desde la aplicación. Los vacíos quedan en NULL
def upgrade():
    op.add_column(
        'user',
        sa.Column('first_name', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True),
    )
    op.add_column(
        'user',
        sa.Column('last_name', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True),
    )
    op.execute(
        """
        UPDATE "user"
        SET first_name = NULLIF(split_part(btrim(full_name), ' ', 1), ''),
            last_name = NULLIF(btrim(regexp_replace(btrim(full_name), '^\\S+\\s*', '')), '')
        WHERE full_name IS NOT NULL
        """
    )
    op.drop_column('user', 'full_name')


def downgrade():
    op.add_column(
        'user',
        sa.Column('full_name', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True),
    )
    # concat_ws ignora los NULL, así que un usuario sin apellidos no acaba con un espacio sobrante.
    # Nombre y apellidos admiten 255 caracteres cada uno: juntos podrían no caber en full_name
    op.execute(
        """
        UPDATE "user"
        SET full_name = NULLIF(left(concat_ws(' ', first_name, last_name), 255), '')
        """
    )
    op.drop_column('user', 'last_name')
    op.drop_column('user', 'first_name')
