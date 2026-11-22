"""limit question length

Revision ID: 2919760e281d
Revises: 6118374dd40f
Create Date: 2026-11-22 21:19:47.832457

"""
from alembic import op
import sqlmodel.sql.sqltypes


# revision identifiers, used by Alembic.
revision = '2919760e281d'
down_revision = '6118374dd40f'
branch_labels = None
depends_on = None


# Escrita a mano: autogenerate no detecta el paso de VARCHAR sin longitud a VARCHAR(n).
# Ninguna fila supera los 800 caracteres porque la API siempre ha validado ese límite
def upgrade():
    op.alter_column(
        'question',
        'question',
        existing_type=sqlmodel.sql.sqltypes.AutoString(),
        type_=sqlmodel.sql.sqltypes.AutoString(length=800),
        existing_nullable=False,
    )


def downgrade():
    op.alter_column(
        'question',
        'question',
        existing_type=sqlmodel.sql.sqltypes.AutoString(length=800),
        type_=sqlmodel.sql.sqltypes.AutoString(),
        existing_nullable=False,
    )
