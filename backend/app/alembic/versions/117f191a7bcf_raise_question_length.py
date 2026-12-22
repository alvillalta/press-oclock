"""raise question length to 25000

Revision ID: 117f191a7bcf
Revises: 7c4e1a9b2d3f
Create Date: 2026-12-18 12:00:00.000000

"""
from alembic import op
import sqlmodel.sql.sqltypes


# revision identifiers, used by Alembic.
revision = '117f191a7bcf'
down_revision = '7c4e1a9b2d3f'
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column(
        'question',
        'question',
        existing_type=sqlmodel.sql.sqltypes.AutoString(length=800),
        type_=sqlmodel.sql.sqltypes.AutoString(length=25000),
        existing_nullable=False,
    )


# Falla a propósito si alguna pregunta supera los 800 caracteres: es preferible a recortarlas y perder datos
def downgrade():
    op.alter_column(
        'question',
        'question',
        existing_type=sqlmodel.sql.sqltypes.AutoString(length=25000),
        type_=sqlmodel.sql.sqltypes.AutoString(length=800),
        existing_nullable=False,
    )
